/** The local server: workspace state and picks for the picker, media by id for both front ends, and render jobs. */
import express, { type NextFunction, type Request, type Response } from "express";
import { createHash } from "node:crypto";
import { createWriteStream, existsSync, mkdirSync, renameSync, rmSync, statSync } from "node:fs";
import { pipeline } from "node:stream/promises";
import { z } from "zod";
import { dirname, extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { run } from "../ingest/exec";
import { videoProxyArgs } from "../ingest/ffmpegArgs";
import { idOf, importFile, SUPPORTED } from "../ingest/importFile";
import { probe } from "../ingest/probe";
import { BedItem, Config, EMPTY_PICKS, MediaItem, Picks, Trip } from "../shared/schema";
import { readJson, writeJsonAtomic, type Workspace } from "../shared/workspace";
import { scanBed } from "./bedScan";
import { buildStoryboard } from "../shared/storyboard";
import { loadState, reelData, type State } from "./state";

export type RenderFn = (opts: { dataUrl: string; outFile: string; onProgress: (p: number) => void }) => Promise<string>;
/** `pastedDir`: where photos and videos pasted or dropped onto squares are kept (see pasted.ts). */
export type AppOptions = { publicUrl: string; today?: string; render?: RenderFn; pastedDir?: string };
type Job = { state: "idle" | "running" | "done" | "failed"; progress: number; output?: string; error?: string };

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const LOCAL_HOST = /^(localhost|127\.0\.0\.1)(:\d+)?$/;
const LOCAL_ORIGIN = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;
const HQ_SIDE = 1920;
const HQ_MARGIN = 0.5;   // seconds kept either side of the opening's trim
const today = () => new Date().toLocaleDateString("sv-SE");   // YYYY-MM-DD in local time

export function createApp(workspace: Workspace, opts: AppOptions): express.Express {
  const ws = { root: resolve(workspace.root) };   // sendFile needs an absolute path
  const app = express();
  const day = () => opts.today ?? today();
  let job: Job = { state: "idle", progress: 0 };

  app.use((req, res, next) => {
    // Only this machine: refuse other host names (DNS rebinding), and let only local pages (Remotion's renderer and
    // Studio) read the reel data and media. Writes must be JSON, so browsers check with us first and other sites cannot.
    if (!LOCAL_HOST.test(req.headers.host ?? "")) {
      res.status(403).json({ error: "This server only answers to localhost" });
      return;
    }
    const origin = req.headers.origin;
    if (origin && LOCAL_ORIGIN.test(origin) && (req.path === "/api/reel" || req.path.startsWith("/media/") || req.path.startsWith("/bed/"))) {
      res.setHeader("Access-Control-Allow-Origin", origin);
      res.setHeader("Vary", "Origin");
    }
    // Uploads are raw bytes; octet-stream is not a type a plain form or a simple cross-site request can send.
    const upload = req.path === "/api/upload" && req.is("application/octet-stream");
    if ((req.method === "POST" || req.method === "PUT") && !req.is("application/json") && !upload) {
      res.status(415).json({ error: "Send JSON" });
      return;
    }
    next();
  });
  app.use(express.json({ limit: "5mb" }));

  // The bed folders' stills are made in the background, one scan at a time; a change while scanning runs one more.
  const bedScan: { running?: Promise<void>; again: boolean } = { again: false };
  const scanBedFolders = () => {
    if (bedScan.running) return void (bedScan.again = true);
    const folders = readJson(ws, "picks.json", Picks, EMPTY_PICKS).bed?.folders ?? [];
    if (!folders.length) return;
    bedScan.running = scanBed(ws, folders)
      .then(() => {}, () => {})
      .finally(() => {
        bedScan.running = undefined;
        if (bedScan.again) (bedScan.again = false), scanBedFolders();
      });
  };

  app.get("/api/state", (_req, res) => {
    const state = loadState(ws, day());
    void prepare(state);
    scanBedFolders();
    res.json(state);
  });

  app.get("/api/bed", (_req, res) => {
    const state = loadState(ws, day());
    const missing = (state.picks.bed?.folders ?? []).filter((f) => !existsSync(f));
    res.json({ items: state.bed, missing, scanning: !!bedScan.running });
  });

  app.post("/api/bed/scan", (_req, res) => {
    scanBedFolders();
    res.json({ scanning: !!bedScan.running });
  });

  app.get("/bed/:id/thumb", (req, res) => {
    const item = readJson(ws, "bed.json", z.array(BedItem), []).find((b) => b.id === req.params.id);
    if (!item) return void res.sendStatus(404);
    res.sendFile(join(ws.root, "proxies", item.thumb), { maxAge: "1h" }, (err) => {
      if (err && !res.headersSent) res.sendStatus(404);
    });
  });

  app.put("/api/picks", (req, res) => {
    const parsed = Picks.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ") });
      return;
    }
    const state = loadState(ws, day(), parsed.data);
    const before = readJson(ws, "picks.json", Picks, EMPTY_PICKS).bed?.folders ?? [];
    writeJsonAtomic(ws, "picks.json", parsed.data);
    if (JSON.stringify(before) !== JSON.stringify(parsed.data.bed?.folders ?? [])) scanBedFolders();
    void prepare(state);
    res.json(state);
  });

  // Thumbnails are asked for by the hundred, so media is looked up in an index of media.json, re-read only when it changes.
  let index = { mtime: -1, byId: new Map<string, MediaItem>() };
  const mediaById = () => {
    const file = join(ws.root, "media.json");
    const mtime = existsSync(file) ? statSync(file).mtimeMs : 0;
    if (mtime !== index.mtime) {
      index = { mtime, byId: new Map(readJson(ws, "media.json", z.array(MediaItem), []).map((m) => [m.id, m])) };
    }
    return index.byId;
  };

  app.get("/media/:id/:variant", (req, res) => {
    const item = mediaById().get(req.params.id);
    const v = req.params.variant;
    const poster = /^poster-(\d+)$/.exec(v);
    const file = !item ? undefined
      : v === "large" || v === "small" || v === "thumb" ? item.files[v]
      : /^hq-\d+\.\d-\d+\.\d$/.test(v) ? (existsSync(hqPath(item.id, v)) ? `${item.id}/${v}.mp4` : undefined)
      : poster ? item.files.posters[Number(poster[1]) - 1] : undefined;
    if (!file) {
      res.sendStatus(404);
      return;
    }
    res.sendFile(join(ws.root, "proxies", file), { maxAge: "1h" }, (err) => {
      if (err && !res.headersSent) res.sendStatus(404);
    });
  });

  // The opening fills the screen, so its window gets a full-size copy. It is made ahead (when the picker loads or saves, and
  // before a render), written under a temporary name and renamed when complete; the reel data never waits for it.
  const making = new Map<string, Promise<boolean>>();
  const hqPath = (id: string, name: string) => join(ws.root, "proxies", id, `${name}.mp4`);
  const openingCopy = (state: State) => {
    const o = state.resolved.opening;
    const item = o && state.media.find((m) => m.id === o.media);
    if (!o || !item || item.type !== "video") return undefined;
    const length = item.duration ?? o.out ?? 4;
    // Only the seconds the opening and pull-back show are copied, not a whole long clip.
    const sb = buildStoryboard(state.resolved, state.cells, state.config);
    const shown = sb.shots.filter((s) => s.type === "opening" || s.type === "pullback").reduce((n, s) => n + s.frames, 0) / sb.fps;
    const start = Math.max(0, Math.round(((o.in ?? 0) - HQ_MARGIN) * 10) / 10);
    const end = Math.min(length, Math.round((Math.min(o.out ?? length, (o.in ?? 0) + shown) + HQ_MARGIN) * 10) / 10);
    return { item, start, end, name: `hq-${start.toFixed(1)}-${end.toFixed(1)}` };
  };
  const prepare = (state: State): Promise<boolean> => {
    const copy = openingCopy(state);
    if (!copy) return Promise.resolve(false);
    const file = hqPath(copy.item.id, copy.name);
    if (existsSync(file)) return Promise.resolve(true);
    if (!making.has(file)) {
      const tmp = file.replace(/\.mp4$/, ".tmp.mp4");
      mkdirSync(dirname(file), { recursive: true });
      // Media read before HDR was noted has no `hdr`: ask the original, so the full-screen opening is never washed out.
      const hdr = copy.item.hdr !== undefined ? Promise.resolve(copy.item.hdr) : probe(copy.item.path).then((p) => p.hdr, () => false);
      making.set(file, hdr.then((isHdr) => run("ffmpeg", videoProxyArgs(copy.item.path, tmp, HQ_SIDE, copy, isHdr)))
        .then(() => (renameSync(tmp, file), true), () => (rmSync(tmp, { force: true }), false))
        .finally(() => making.delete(file)));
    }
    return making.get(file)!;
  };
  const ready = (state: State) => {
    const copy = openingCopy(state);
    return copy && existsSync(hqPath(copy.item.id, copy.name))
      ? new Map([[copy.item.id, { name: copy.name, start: copy.start }]]) : new Map();
  };

  // A photo pasted or a file dropped onto a square: kept as a copy named by its day and content, imported at once, added to
  // media.json. The picker then adds it to the square's list through the picks, like any other footage.
  let uploads = 0;
  app.post("/api/upload", async (req, res) => {
    const q = req.query as Record<string, string | undefined>;
    const ext = extname(q.name ?? "").toLowerCase();
    const fail = (status: number, error: string) => res.status(status).json({ error });
    if (!SUPPORTED.has(ext)) return void fail(400, `Photos and videos only (${[...SUPPORTED].join(", ")})`);
    if (!opts.pastedDir) return void fail(500, "This server has no folder for pasted files");
    const state = loadState(ws, day());
    const r = state.resolved.events.find((e) => e.event.id === q.event);
    if (!r) return void fail(404, "That event is not in this year's list");
    const on = q.day ?? "";
    if (!/^\d{4}-\d{2}-\d{2}$/.test(on)) return void fail(400, `${on || "The day"} is not a date (YYYY-MM-DD)`);
    if (!(on >= r.event.date && on <= (r.event.until ?? r.event.date))) return void fail(400, `${on || "That day"} is not one of ${r.event.name}'s days`);

    mkdirSync(opts.pastedDir, { recursive: true });
    const tmp = join(opts.pastedDir, `.upload-${process.pid}-${++uploads}.tmp`);
    let created: string | undefined;
    try {
      const hash = createHash("sha1");
      let size = 0;
      req.on("data", (chunk: Buffer) => (hash.update(chunk), (size += chunk.length)));
      await pipeline(req, createWriteStream(tmp));
      if (!size) return void fail(400, "Nothing was sent");
      const file = join(opts.pastedDir, `${on}-${hash.digest("hex").slice(0, 16)}${ext}`);
      if (existsSync(file)) rmSync(tmp);
      else renameSync(tmp, (created = file));
      const st = statSync(file);
      const id = idOf(file, st.size, st.mtimeMs);
      const known = readJson(ws, "media.json", z.array(MediaItem), []);
      const existing = known.find((m) => m.id === id);
      if (existing) return void res.json({ media: existing });
      const config = readJson(ws, "reel.config.json", Config);
      const trips = readJson(ws, "trips.json", z.array(Trip), []);
      let item: MediaItem;
      try {
        item = await importFile(file, id, st.mtime, config, trips, join(ws.root, "proxies"), on);
      } catch (err) {
        rmSync(join(ws.root, "proxies", id), { recursive: true, force: true });
        throw err;
      }
      const latest = readJson(ws, "media.json", z.array(MediaItem), []).filter((m) => m.id !== id);
      writeJsonAtomic(ws, "media.json", [...latest, item].sort((a, b) => Date.parse(a.takenAt) - Date.parse(b.takenAt)));
      res.json({ media: item });
    } catch (err) {
      if (created) rmSync(created, { force: true });
      fail(400, `Could not read that file: ${(err as Error).message.split("\n")[0]}`);
    } finally {
      rmSync(tmp, { force: true });
    }
  });

  app.get("/api/reel", (_req, res) => {
    const state = loadState(ws, day());
    res.json(reelData(state, opts.publicUrl, ready(state)));
  });

  app.post("/api/prepare", async (_req, res) => {
    res.json({ hq: await prepare(loadState(ws, day())) });
  });

  app.post("/api/render", (_req, res) => {
    if (job.state === "running") {
      res.status(409).json(job);
      return;
    }
    if (!opts.render) {
      res.status(501).json({ error: "Rendering is not available in this server" });
      return;
    }
    const state = loadState(ws, day());
    const { config } = state;
    const stamp = new Date().toISOString().slice(0, 16).replace(/[-:]/g, "").replace("T", "-");
    mkdirSync(join(ws.root, "out"), { recursive: true });
    const outFile = join(ws.root, "out", `reel-${config.year}-${stamp}.mp4`);
    job = { state: "running", progress: 0 };
    prepare(state)
      .then(() => opts.render!({ dataUrl: `${opts.publicUrl}/api/reel`, outFile, onProgress: (p) => (job.progress = p) }))
      .then((output) => (job = { state: "done", progress: 1, output }))
      .catch((err: Error) => (job = { state: "failed", progress: job.progress, error: err.message }));
    res.status(202).json(job);
  });

  app.get("/api/render", (_req, res) => {
    res.json(job);
  });

  const picker = join(REPO, "dist", "picker");
  if (existsSync(picker)) app.use(express.static(picker));

  app.use((err: Error & { status?: number }, _req: Request, res: Response, _next: NextFunction) => {
    res.status(err.status && err.status < 500 ? err.status : 500).json({ error: err.message });
  });
  return app;
}
