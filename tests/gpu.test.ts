import { expect, test } from "vitest";
import { renderSpeed, withGpuFallback } from "../src/server/speed";
import { Config } from "../src/shared/schema";

test("renders draw on the graphics card and decode clips on four threads, unless the config says no GPU", () => {
  expect(renderSpeed(true)).toEqual({ chromiumOptions: { gl: "angle" }, offthreadVideoThreads: 4 });
  expect(renderSpeed(false)).toEqual({ chromiumOptions: {}, offthreadVideoThreads: 4 });
  expect(Config.parse({ media: [], timezone: "Europe/Amsterdam", year: 2026 }).gpu).toBe(true);
});

test("a GPU render that fails before its first frame is tried once more on the processor", async () => {
  const tries: boolean[] = [];
  const result = await withGpuFallback(true, async (gpu) => {
    tries.push(gpu);
    if (gpu) throw new Error("GL context could not be created");
    return "reel.mp4";
  });
  expect(result).toBe("reel.mp4");
  expect(tries).toEqual([true, false]);
});

test("a failure after frames were made, a cancel, or a render already on the processor is not tried again", async () => {
  const tries: boolean[] = [];
  await expect(withGpuFallback(true, async (gpu, started) => {
    tries.push(gpu);
    started();
    throw new Error("No frame found");
  })).rejects.toThrow("No frame found");
  expect(tries).toEqual([true]);

  const controller = new AbortController();
  controller.abort();
  await expect(withGpuFallback(true, async () => { throw new Error("cancelled"); }, controller.signal)).rejects.toThrow("cancelled");

  const cpu: boolean[] = [];
  await expect(withGpuFallback(false, async (gpu) => { cpu.push(gpu); throw new Error("x"); })).rejects.toThrow("x");
  expect(cpu).toEqual([false]);
});
