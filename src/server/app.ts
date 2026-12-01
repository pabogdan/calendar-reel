/** The local server: workspace state and picks for the picker, media by id for both front ends, and render jobs. */
import express, { type NextFunction, type Request, type Response } from "express";
import { existsSync, mkdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { Picks } from "../shared/schema";
import { writeJsonAtomic, type Workspace } from "../shared/workspace";
import { loadState, reelData } from "./state";

export type RenderFn = (opts: { dataUrl: string; outFile: string; onProgress: (p: number) => void }) => Promise<string>;
export type AppOptions = { publicUrl: string; today?: string; render?: RenderFn };
type Job = { state: "idle" | "running" | "done" | "failed"; progress: number; output?: string; error?: string };

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const today = () => new Date().toLocaleDateString("sv-SE");   // YYYY-MM-DD in local time

export function createApp(ws: Workspace, opts: AppOptions): express.Express {
  const app = express();
  const day = () => opts.today ?? today();
  let job: Job = { state: "idle", progress: 0 };

  app.use((_req, res, next) => {
    res.setHeader("Access-Control-Allow-Origin", "*");
    next();
  });
  app.use(express.json({ limit: "5mb" }));

  app.get("/api/state", (_req, res) => {
    res.json(loadState(ws, day()));
  });

  app.put("/api/picks", (req, res) => {
    const parsed = Picks.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ") });
      return;
    }
    const state = loadState(ws, day(), parsed.data);
    writeJsonAtomic(ws, "picks.json", parsed.data);
    res.json(state);
  });

  app.get("/media/:id/:variant", (req, res) => {
    const item = loadState(ws, day()).media.find((m) => m.id === req.params.id);
    const v = req.params.variant;
    const poster = /^poster-(\d+)$/.exec(v);
    const file = !item ? undefined
      : v === "large" || v === "small" || v === "thumb" ? item.files[v]
      : poster ? item.files.posters[Number(poster[1]) - 1] : undefined;
    if (!file) {
      res.sendStatus(404);
      return;
    }
    res.sendFile(join(ws.root, "proxies", file), { maxAge: "1h" }, (err) => {
      if (err && !res.headersSent) res.sendStatus(404);
    });
  });

  app.get("/api/reel", (_req, res) => {
    res.json(reelData(loadState(ws, day()), opts.publicUrl));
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
    const { config } = loadState(ws, day());
    const stamp = new Date().toISOString().slice(0, 16).replace(/[-:]/g, "").replace("T", "-");
    mkdirSync(join(ws.root, "out"), { recursive: true });
    const outFile = join(ws.root, "out", `reel-${config.year}-${stamp}.mp4`);
    job = { state: "running", progress: 0 };
    opts
      .render({ dataUrl: `${opts.publicUrl}/api/reel`, outFile, onProgress: (p) => (job.progress = p) })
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
