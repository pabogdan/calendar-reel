import { bundle } from "@remotion/bundler";
import { renderStill, selectComposition } from "@remotion/renderer";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, statSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { prepareDemoWorkspace } from "../examples/demo/make-media";
import { runIngest } from "../src/ingest/run";
import { createApp } from "../src/server/app";
import { ENTRY } from "../src/server/render";

const hasFfmpeg = spawnSync("ffprobe", ["-version"]).status === 0;
const pngSize = (file: string) => {
  const b = readFileSync(file);
  return { width: b.readUInt32BE(16), height: b.readUInt32BE(20) };
};

test.skipIf(!hasFfmpeg)("the demo reel renders its opening, pull-back, fly-over and strip", async () => {
  const ws = { root: mkdtempSync(join(tmpdir(), "reel-smoke-")) };
  await prepareDemoWorkspace(ws.root);
  await runIngest(ws, {});

  const server = createApp(ws, { publicUrl: "http://127.0.0.1:0", today: "2026-12-01" }).listen(0, "127.0.0.1");
  await new Promise((r) => server.once("listening", r));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  // URLs inside the reel data must point at this server
  const app = createApp(ws, { publicUrl: base, today: "2026-12-01" });
  server.removeAllListeners("request");
  server.on("request", app);

  try {
    const serveUrl = await bundle({ entryPoint: ENTRY });
    const inputProps = { dataUrl: `${base}/api/reel` };
    const composition = await selectComposition({ serveUrl, id: "Reel", inputProps });
    expect(composition.durationInFrames).toBe(1050);
    for (const frame of [30, 200, 700, composition.durationInFrames - 1]) {
      const output = join(ws.root, `frame-${frame}.png`);
      await renderStill({ composition, serveUrl, frame, output, inputProps });
      expect(pngSize(output)).toEqual({ width: 1080, height: 1920 });
      expect(statSync(output).size).toBeGreaterThan(30_000);       // not a blank frame
    }
  } finally {
    server.close();
  }
}, 600_000);
