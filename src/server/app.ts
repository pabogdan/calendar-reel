/** The local server: workspace state and picks for the picker, media by id for both front ends, and render jobs. */
import express, { type NextFunction, type Request, type Response } from "express";
import { createHash } from "node:crypto";
import { createWriteStream, existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { pipeline } from "node:stream/promises";
import { z } from "zod";
import { dirname, extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { countFrames, makeBackdrop, makeBackdropFrames, type MadeBackdrop } from "../backdrop/make";
import { run } from "../ingest/exec";
import { videoProxyArgs } from "../ingest/ffmpegArgs";
import { idOf, importFile, makeVideoCopies, SUPPORTED } from "../ingest/importFile";
import { probe } from "../ingest/probe";
import { FLAG_FONT_PATH } from "../shared/flags";
import { IngestProgress, isStale, running } from "../shared/ingestProgress";
import { BackdropSource, BedItem, Config, EMPTY_PICKS, ItemRef, MediaItem, Picks, Trip } from "../shared/schema";
import { readJson, writeJsonAtomic, type Workspace } from "../shared/workspace";
import { scanBed, type BedProgress } from "./bedScan";
import { createCopier, URGENCY } from "./copier";
import { estimate, secondsLeft, type RenderStats } from "../shared/renderTime";
import { buildStoryboard } from "../shared/storyboard";
import { loadState, reelData, type State } from "./state";

/** `signal`: aborted when the render is cancelled; the render then stops and rejects. */
export type RenderFn = (opts: { dataUrl: string; outFile: string; onProgress: (p: number) => void; signal?: AbortSignal }) => Promise<string>;
/**
 * `pastedDir`: where photos and videos pasted or dropped onto squares are kept (see pasted.ts). `background`: make the
 * reel's video copies ahead, while nothing else is going on.
 */
export type AppOptions = { publicUrl: string; today?: string; render?: RenderFn; still?: StillFn; pastedDir?: string; background?: boolean };
/** Renders one frame of the reel (`last`: its final frame, the closing screen) to a PNG at `outFile`. */
export type StillFn = (opts: { dataUrl: string; frame: "last"; outFile: string }) => Promise<void>;
/**
 * A render: `stage` while running; `secondsLeft` while running and `estimate` (a whole render) otherwise, when there is
 * a speed to go on; `tookSeconds` once done.
 */
type Job = {
  state: "idle" | "running" | "done" | "failed" | "cancelled"; progress: number; stage?: "preparing" | "rendering";
  secondsLeft?: number; estimate?: number; tookSeconds?: number; output?: string; error?: string;
};
const RenderStatsFile = z.object({ secondsPerFrame: z.number().positive() });

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const LOCAL_HOST = /^(localhost|127\.0\.0\.1)(:\d+)?$/;
const LOCAL_ORIGIN = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;
/** Twemoji's country flags (CC-BY 4.0), from an optional package: Windows draws flag emoji as two letters without it. */
const FLAG_FONT_FILE = join(REPO, "node_modules", "country-flag-emoji-polyfill", "dist", "TwemojiCountryFlags.woff2");
const HQ_SIDE = 1920;
const HQ_MARGIN = 0.5;   // seconds kept either side of a full-screen clip's window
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
    if (origin && LOCAL_ORIGIN.test(origin) && (req.path === "/api/reel" || req.path === FLAG_FONT_PATH || req.path.startsWith("/media/") || req.path.startsWith("/bed/") || req.path.startsWith("/backdrop/"))) {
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
  const bedScan: { running?: Promise<void>; again: boolean; progress?: BedProgress } = { again: false };
  const scanBedFolders = () => {
    if (bedScan.running) return void (bedScan.again = true);
    const folders = readJson(ws, "picks.json", Picks, EMPTY_PICKS).bed?.folders ?? [];
    if (!folders.length) return;
    bedScan.progress = undefined;
    bedScan.running = scanBed(ws, folders, { onProgress: (p) => (bedScan.progress = p) })
      .then(() => {}, () => {})
      .finally(() => {
        bedScan.running = undefined;
        if (bedScan.again) (bedScan.again = false), scanBedFolders();
      });
  };

  app.get("/api/state", (_req, res) => {
    const state = loadState(ws, day());
    void prepare(state);
    if (opts.background) copier.later(played(state));
    scanBedFolders();
    res.json(state);
  });

  app.get("/api/bed", (_req, res) => {
    const state = loadState(ws, day());
    const missing = (state.picks.bed?.folders ?? []).filter((f) => !existsSync(f));
    res.json({ items: state.bed, missing, scanning: !!bedScan.running, ...(bedScan.running && bedScan.progress ? { progress: bedScan.progress } : {}) });
  });

  // How far `npm run ingest` is, from the file it writes as it goes; `stale` when it stopped saying so (closed, crashed).
  app.get("/api/ingest", (_req, res) => {
    let progress: IngestProgress | undefined;
    try {
      progress = readJson(ws, "ingest-progress.json", IngestProgress.optional(), undefined);
    } catch {
      progress = undefined;   // half written or from an older version: say nothing rather than fail
    }
    res.json(progress ? { progress, stale: isStale(progress, Date.now()) } : {});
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

  // A video's playable copies are made when first needed, so the import only makes thumbnails. One the picker is waiting
  // for goes first; until both copies are made, the request waits.
  const proxies = join(ws.root, "proxies");
  const copier = createCopier({
    make: async (item) => {
      if (!existsSync(item.path)) throw new Error("original not found");   // its disk is unplugged
      await makeVideoCopies(item, proxies);
    },
    ready: (item) => !!item.files.small && !!item.files.large && existsSync(join(proxies, item.files.small)) && existsSync(join(proxies, item.files.large)),
    idle: () => {
      // An import reads the same disk: background copies wait until it is done.
      try {
        const p = readJson(ws, "ingest-progress.json", IngestProgress.optional(), undefined);
        return !p || !running(p) || isStale(p, Date.now());
      } catch {
        return true;
      }
    },
  });
  // Whether a video plays in the browser as it is (H.264, not HDR), so the picker's player can be sent the original.
  const asIs = new Map<string, boolean>();
  const playsAsIs = async (item: MediaItem): Promise<boolean> => {
    if (!existsSync(item.path)) return false;
    if (item.codec) return item.codec === "h264" && !item.hdr;
    if (!asIs.has(item.id)) asIs.set(item.id, await probe(item.path).then((p) => p.codec === "h264" && !p.hdr, () => false));
    return asIs.get(item.id)!;
  };
  const sent = (res: Response) => (err?: Error) => {
    if (err && !res.headersSent) res.sendStatus(404);
  };

  // What the picker shows now (an event's clips): their copies are made next, so they play at once when clicked.
  app.post("/api/warm", (req, res) => {
    const ids = z.object({ ids: z.array(z.string()).max(500) }).safeParse(req.body);
    if (!ids.success) return void res.status(400).json({ error: "ids: a list of media ids" });
    const byId = mediaById();
    copier.soon(ids.data.ids.map((id) => byId.get(id)).filter((m): m is MediaItem => m?.type === "video"));
    res.json({ queued: copier.pending() });
  });

  app.get("/media/:id/:variant", async (req, res) => {
    const item = mediaById().get(req.params.id);
    const v = req.params.variant;
    const poster = /^poster-(\d+)$/.exec(v);
    const file = !item ? undefined
      : v === "large" || v === "small" || v === "thumb" ? item.files[v]
      : /^hq-\d+\.\d-\d+\.\d(-a)?$/.test(v) ? (existsSync(hqPath(item.id, v)) ? `${item.id}/${v}.mp4` : undefined)
      : poster ? item.files.posters[Number(poster[1]) - 1] : undefined;
    if (!file) {
      res.sendStatus(404);
      return;
    }
    if (item && item.type === "video" && (v === "small" || v === "large") && !existsSync(join(proxies, file))) {
      if (v === "large" && (await playsAsIs(item))) {
        // The picker's player gets the original: no copy to wait for. Browsers play H.264 in a .mov as they do in an .mp4.
        res.type("video/mp4");
        return void res.sendFile(item.path, { maxAge: "1h", dotfiles: "allow" }, sent(res));
      }
      if (!(await copier.want(item, URGENCY.now))) return void res.sendStatus(404);
    }
    res.sendFile(join(proxies, file), { maxAge: "1h" }, sent(res));
  });

  // The opening and each dive fill the screen, so their windows get full-size copies. They are made ahead (when the picker
  // loads or saves, and before a render), written under a temporary name and renamed when complete; the reel data never
  // waits for them.
  const making = new Map<string, Promise<boolean>>();
  const hqPath = (id: string, name: string) => join(ws.root, "proxies", id, `${name}.mp4`);
  const clipCopies = (state: State) => {
    const sb = buildStoryboard(state.resolved, state.cells, state.config);
    const seconds = (frames: number) => frames / sb.fps;
    const wanted: { ref: ItemRef; from: number; shown: number }[] = [];
    const o = state.resolved.opening;
    // Only the seconds shown are copied, not a whole long clip: the opening's through the pull-back, a dive's from its lead-in.
    if (o) wanted.push({ ref: o, from: o.in ?? 0, shown: seconds(sb.shots.filter((s) => s.type === "opening" || s.type === "pullback").reduce((n, s) => n + s.frames, 0)) });
    for (const d of sb.shots) {
      if (d.type === "dive" && d.clip) wanted.push({ ref: d.clip, from: Math.max(0, (d.clip.in ?? 0) - seconds(d.keys[1].frame)), shown: seconds(d.frames) });
    }
    const copies = new Map<string, { item: MediaItem; start: number; end: number; name: string; sound: boolean }>();
    for (const { ref, from, shown } of wanted) {
      const item = state.media.find((m) => m.id === ref.media);
      if (!item || item.type !== "video" || copies.has(item.id)) continue;   // one window per clip: the first one asked for
      const length = item.duration ?? ref.out ?? 4;
      const start = Math.max(0, Math.round((from - HQ_MARGIN) * 10) / 10);
      const end = Math.min(length, Math.round((Math.min(ref.out ?? length, from + shown) + HQ_MARGIN) * 10) / 10);
      // "-a": with the clip's sound. Copies made before the reel had sound are silent, so they are made again.
      copies.set(item.id, { item, start, end, name: `hq-${start.toFixed(1)}-${end.toFixed(1)}${state.config.sound ? "-a" : ""}`, sound: state.config.sound });
    }
    return [...copies.values()];
  };
  const prepareOne = (copy: ReturnType<typeof clipCopies>[number]): Promise<boolean> => {
    const file = hqPath(copy.item.id, copy.name);
    const item = copy.item;
    if (existsSync(file)) return Promise.resolve(true);
    if (!existsSync(item.path)) return Promise.resolve(false);   // its disk is unplugged
    if (!making.has(file)) {
      const tmp = file.replace(/\.mp4$/, ".tmp.mp4");
      mkdirSync(dirname(file), { recursive: true });
      // Media read before HDR was noted has no `hdr`: ask the original, so a clip is never washed out.
      const hdr = item.hdr !== undefined ? Promise.resolve(item.hdr) : probe(item.path).then((p) => p.hdr, () => false);
      making.set(file, hdr.then((isHdr) => run("ffmpeg", videoProxyArgs(item.path, tmp, HQ_SIDE, copy, isHdr, copy.sound)))
        .then(() => (renameSync(tmp, file), true), () => (rmSync(tmp, { force: true }), false))
        .finally(() => making.delete(file)));
    }
    return making.get(file)!;
  };
  /** The videos the reel plays in its squares, the opening and dives included. */
  const played = (state: State): MediaItem[] => {
    const ids = new Set<string>();
    for (const r of state.resolved.events) for (const ref of [...r.items, ...Object.values(r.days).flat()]) ids.add(ref.media);
    for (const ref of [state.resolved.opening, ...(state.resolved.dives ?? [])]) if (ref) ids.add(ref.media);
    return state.media.filter((m) => m.type === "video" && ids.has(m.id) && !state.picks.hidden.includes(m.id));
  };
  /**
   * Makes the missing full-size copies, one at a time; true when there are copies and all of them are ready. With
   * `forRender`, also the playable copies of every video the reel plays, so the render never waits on one frame by frame.
   */
  const prepare = async (state: State, forRender = false): Promise<boolean> => {
    const copies = clipCopies(state);
    const squares = forRender ? Promise.all(played(state).map((item) => copier.want(item, URGENCY.render))) : undefined;
    const frames = forRender ? prepareBackdrop(state) : undefined;
    let all = copies.length > 0;
    for (const copy of copies) all = (await prepareOne(copy)) && all;
    await squares;
    await frames;
    return all;
  };
  /** The chosen background video's frames as pictures (see makeBackdropFrames); if that fails, the reel plays the video. */
  const makingFrames = new Map<string, Promise<unknown>>();
  const prepareBackdrop = (state: State): Promise<unknown> => {
    const b = state.picks.backdrop;
    if (!b || !existsSync(join(backdrops, b.file))) return Promise.resolve();
    if (!makingFrames.has(b.file)) {
      makingFrames.set(b.file, makeBackdropFrames(backdrops, b, state.config.output.fps).catch(() => undefined)
        .finally(() => makingFrames.delete(b.file)));
    }
    return makingFrames.get(b.file)!;
  };
  const ready = (state: State) =>
    new Map(clipCopies(state).filter((c) => existsSync(hqPath(c.item.id, c.name))).map((c) => [c.item.id, { name: c.name, start: c.start, end: c.end }]));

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

  // The background video: made here from a built-in pattern or the owner's clip, kept in the backdrops folder, and named in
  // the picks by the picker. The request waits until the file is made (seconds for a pattern); the same source twice is
  // made once.
  const backdrops = join(ws.root, "backdrops");
  const makingBackdrop = new Map<string, Promise<MadeBackdrop>>();
  app.post("/api/backdrop", async (req, res) => {
    const from = BackdropSource.safeParse(req.body);
    if (!from.success) return void res.status(400).json({ error: "Send a pattern ({ style, seed }) or a video ({ clip: its path })" });
    const source = "clip" in from.data ? { clip: from.data.clip.trim().replace(/^"|"$/g, "") } : from.data;
    const key = JSON.stringify(source);
    if (!makingBackdrop.has(key)) {
      const { output } = readJson(ws, "reel.config.json", Config);
      makingBackdrop.set(key, makeBackdrop(backdrops, source, output).finally(() => makingBackdrop.delete(key)));
    }
    try {
      res.json({ ...(await makingBackdrop.get(key)!), from: source });
    } catch (err) {
      res.status(400).json({ error: `Could not make the background video: ${(err as Error).message.split("\n")[0]}` });
    }
  });

  app.get("/backdrop/:file", (req, res) => {
    if (!/^[\w.-]+\.mp4$/.test(req.params.file)) return void res.sendStatus(404);
    res.sendFile(join(backdrops, req.params.file), { maxAge: "1h" }, sent(res));
  });

  app.get("/backdrop/:dir/:frame", (req, res) => {
    const { dir, frame } = req.params;
    if (!/^[\w-]+(\.[\w-]+)*\.frames$/.test(dir) || !/^\d{4}\.jpg$/.test(frame)) return void res.sendStatus(404);
    res.sendFile(join(backdrops, dir, frame), { maxAge: "1h" }, sent(res));
  });

  app.get(FLAG_FONT_PATH, (_req, res) => {
    if (!existsSync(FLAG_FONT_FILE)) return void res.sendStatus(404);
    res.sendFile(FLAG_FONT_FILE, { maxAge: "1d" });
  });

  app.get("/api/reel", (_req, res) => {
    const state = loadState(ws, day());
    res.json(reelData(state, opts.publicUrl, ready(state), (file) => existsSync(join(backdrops, file)), (file) => countFrames(backdrops, file)));
  });

  app.post("/api/prepare", async (_req, res) => {
    res.json({ hq: await prepare(loadState(ws, day()), true) });
  });

  // One render at a time: first the copies it needs ("preparing"), then the frames ("rendering"). Each finished render
  // leaves its speed in render-stats.json, which estimates the next one; Cancel stops it at once.
  const lastStats = (): RenderStats | undefined => {
    try {
      return readJson(ws, "render-stats.json", RenderStatsFile.optional(), undefined);
    } catch {
      return undefined;
    }
  };
  let renders = 0;
  let current: { id: number; controller: AbortController; frames: number; renderingSince?: number } | undefined;
  const status = (): Job => {
    if (job.state === "running" && current) {
      const elapsed = current.renderingSince ? (Date.now() - current.renderingSince) / 1000 : 0;
      const left = secondsLeft(job.progress, elapsed, current.frames, lastStats());
      return left === undefined ? job : { ...job, secondsLeft: Math.round(left) };
    }
    if (job.state === "running") return job;
    const s = loadState(ws, day());
    const whole = estimate(buildStoryboard(s.resolved, s.cells, s.config).totalFrames, lastStats());
    return whole === undefined ? job : { ...job, estimate: Math.round(whole) };
  };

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
    const stamp = new Date().toISOString().slice(0, 19).replace(/[-:]/g, "").replace("T", "-");
    mkdirSync(join(ws.root, "out"), { recursive: true });
    const outFile = join(ws.root, "out", `reel-${config.year}-${stamp}.mp4`);
    const run = { id: ++renders, controller: new AbortController(), frames: buildStoryboard(state.resolved, state.cells, config).totalFrames } as NonNullable<typeof current>;
    const mine = () => current?.id === run.id;
    current = run;
    job = { state: "running", progress: 0, stage: "preparing" };
    prepare(state, true)
      .then(() => {
        run.controller.signal.throwIfAborted();
        run.renderingSince = Date.now();
        if (mine()) job = { ...job, stage: "rendering" };
        return opts.render!({
          dataUrl: `${opts.publicUrl}/api/reel`, outFile, signal: run.controller.signal,
          onProgress: (p) => void (mine() && (job.progress = p)),
        });
      })
      .then((output) => {
        if (!mine()) return;
        const took = (Date.now() - run.renderingSince!) / 1000;
        writeJsonAtomic(ws, "render-stats.json", { secondsPerFrame: took / run.frames });
        job = { state: "done", progress: 1, output, tookSeconds: Math.round(took) };
        current = undefined;
      })
      .catch((err: Error) => {
        if (run.controller.signal.aborted) return void rmSync(outFile, { force: true });   // a cancelled render leaves no half file
        if (!mine()) return;
        job = { state: "failed", progress: job.progress, error: err.message };
        current = undefined;
      });
    res.status(202).json(job);
  });

  app.post("/api/render/cancel", (_req, res) => {
    if (job.state !== "running" || !current) return void res.status(409).json(job);
    current.controller.abort();
    current = undefined;
    job = { state: "cancelled", progress: job.progress };
    res.json(status());
  });

  app.get("/api/render", (_req, res) => {
    res.json(status());
  });

  // The closing screen as a still, rendered the way the export renders it, from the picks as they are now. Requests that
  // arrive while one is rendering share it.
  let stills = 0;
  let closing: Promise<Buffer> | undefined;
  app.get("/api/preview/closing.png", (_req, res, next) => {
    if (!opts.still) return void res.status(501).json({ error: "Previews are not available in this server" });
    const still = opts.still;
    closing ??= (async () => {
      const outFile = join(tmpdir(), `reel-closing-${process.pid}-${++stills}.png`);
      try {
        await still({ dataUrl: `${opts.publicUrl}/api/reel`, frame: "last", outFile });
        return readFileSync(outFile);
      } finally {
        rmSync(outFile, { force: true });
        closing = undefined;
      }
    })();
    closing.then((png) => void res.setHeader("Cache-Control", "no-store").type("png").send(png)).catch(next);
  });

  const picker = join(REPO, "dist", "picker");
  if (existsSync(picker)) app.use(express.static(picker));

  app.use((err: Error & { status?: number }, _req: Request, res: Response, _next: NextFunction) => {
    res.status(err.status && err.status < 500 ? err.status : 500).json({ error: err.message });
  });
  return app;
}
