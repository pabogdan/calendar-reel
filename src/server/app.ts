/** The local server: workspace state and picks for the picker, media by id for both front ends, and render jobs. */
import express, { type NextFunction, type Request, type Response } from "express";
import { existsSync, mkdirSync, renameSync, rmSync, statSync } from "node:fs";
import { z } from "zod";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { run } from "../ingest/exec";
import { videoProxyArgs } from "../ingest/ffmpegArgs";
import { MediaItem, Picks } from "../shared/schema";
import { readJson, writeJsonAtomic, type Workspace } from "../shared/workspace";
import { loadState, reelData, type State } from "./state";

export type RenderFn = (opts: { dataUrl: string; outFile: string; onProgress: (p: number) => void }) => Promise<string>;
export type AppOptions = { publicUrl: string; today?: string; render?: RenderFn };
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
    if (origin && LOCAL_ORIGIN.test(origin) && (req.path === "/api/reel" || req.path.startsWith("/media/"))) {
      res.setHeader("Access-Control-Allow-Origin", origin);
      res.setHeader("Vary", "Origin");
    }
    if ((req.method === "POST" || req.method === "PUT") && !req.is("application/json")) {
      res.status(415).json({ error: "Send JSON" });
      return;
    }
    next();
  });
  app.use(express.json({ limit: "5mb" }));

  app.get("/api/state", (_req, res) => {
    const state = loadState(ws, day());
    void prepare(state);
    res.json(state);
  });

  app.put("/api/picks", (req, res) => {
    const parsed = Picks.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ") });
      return;
    }
    const state = loadState(ws, day(), parsed.data);
    writeJsonAtomic(ws, "picks.json", parsed.data);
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
    const start = Math.max(0, Math.round(((o.in ?? 0) - HQ_MARGIN) * 10) / 10);
    const end = Math.min(length, Math.round(((o.out ?? length) + HQ_MARGIN) * 10) / 10);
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
      making.set(file, run("ffmpeg", videoProxyArgs(copy.item.path, tmp, HQ_SIDE, copy))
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
