import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { renderLabel } from "../src/picker/App";
import { createApp, type RenderFn } from "../src/server/app";
import { estimate, formatDuration, secondsLeft } from "../src/shared/renderTime";

test("before a render has got going, time left comes from the last render's speed; then from its own", () => {
  const last = { secondsPerFrame: 0.2 };
  expect(secondsLeft(0, 0, 1000, last)).toBe(200);
  expect(secondsLeft(0.02, 3, 1000, last)).toBeCloseTo(196);
  expect(secondsLeft(0.25, 30, 1000, last)).toBe(90);   // a quarter in 30 s: 90 s to go, whatever the last render did
  expect(secondsLeft(0.02, 3, 1000)).toBeUndefined();
  expect(estimate(1050, last)).toBe(210);
  expect(estimate(1050)).toBeUndefined();
});

test("durations read as a person would say them", () => {
  expect(formatDuration(20)).toBe("less than a minute");
  expect(formatDuration(70)).toBe("about a minute");
  expect(formatDuration(7 * 60 + 10)).toBe("about 7 minutes");
  expect(formatDuration(80 * 60)).toBe("about 1 h 20 min");
});

test("the render button shows the estimate before, the stage and time left during", () => {
  expect(renderLabel({ state: "idle", progress: 0 })).toBe("Render");
  expect(renderLabel({ state: "done", progress: 1, estimate: 300 })).toBe("Render (about 5 minutes)");
  expect(renderLabel({ state: "running", progress: 0, stage: "preparing" })).toBe("Preparing clips");
  expect(renderLabel({ state: "running", progress: 0.4, stage: "rendering", secondsLeft: 125 })).toBe("Rendering 40%, about 2 minutes left");
});

test("a render can be cancelled at once; a finished one leaves its speed for the next estimate", async () => {
  const root = mkdtempSync(join(tmpdir(), "reel-render-time-"));
  writeFileSync(join(root, "reel.config.json"), JSON.stringify({ media: [], timezone: "Europe/Amsterdam", year: 2026 }));
  const signals: AbortSignal[] = [];
  let finish: (() => void) | undefined;
  const render: RenderFn = ({ outFile, onProgress, signal }) => new Promise((resolve, reject) => {
    signals.push(signal!);
    onProgress(0.5);
    signal!.addEventListener("abort", () => reject(new Error("cancelled")));
    finish = () => (writeFileSync(outFile, "mp4"), resolve(outFile));
  });
  const server = createApp({ root }, { publicUrl: "http://127.0.0.1:0", today: "2026-12-01", render }).listen(0, "127.0.0.1");
  await new Promise((r) => server.once("listening", r));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const post = (path: string) => fetch(`${base}${path}`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
  const status = async () => (await fetch(`${base}/api/render`)).json();
  const until = async (check: (s: { state: string; stage?: string }) => boolean) => {
    for (let i = 0; i < 100; i++) {
      const s = await status();
      if (check(s)) return s;
      await new Promise((r) => setTimeout(r, 20));
    }
    throw new Error("timed out");
  };
  try {
    expect(await status()).not.toHaveProperty("estimate");   // no render yet: nothing to go on
    expect((await post("/api/render")).status).toBe(202);
    await until((s) => s.stage === "rendering");
    const cancelled = await (await post("/api/render/cancel")).json();
    expect(cancelled.state).toBe("cancelled");
    expect(signals[0].aborted).toBe(true);
    expect((await post("/api/render/cancel")).status).toBe(409);   // nothing running

    expect((await post("/api/render")).status).toBe(202);   // a new one starts at once
    await until((s) => s.stage === "rendering");
    finish!();
    const done = await until((s) => s.state === "done");
    expect(done).toMatchObject({ state: "done", tookSeconds: expect.any(Number) });
    expect(JSON.parse(readFileSync(join(root, "render-stats.json"), "utf8")).secondsPerFrame).toBeGreaterThan(0);
    expect((await status()).estimate).toEqual(expect.any(Number));
  } finally {
    server.close();
  }
});
