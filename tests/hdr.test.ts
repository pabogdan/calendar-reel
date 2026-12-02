import { spawnSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeAll, describe, expect, test } from "vitest";
import { probe } from "../src/ingest/probe";

const dir = mkdtempSync(join(tmpdir(), "reel-hdr-"));
const hdr = join(dir, "hdr.mp4");
const sdr = join(dir, "sdr.mp4");
const make = (out: string, extra: string[]) =>
  spawnSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "testsrc=size=64x64:duration=1", ...extra, out]).status === 0;
let ready = false;

beforeAll(() => {
  ready = make(hdr, ["-c:v", "libx265", "-pix_fmt", "yuv420p10le", "-color_primaries", "bt2020", "-color_trc", "smpte2084", "-colorspace", "bt2020nc", "-x265-params", "log-level=none"])
    && make(sdr, ["-c:v", "libx264", "-pix_fmt", "yuv420p"]);
}, 60_000);

describe("telling HDR video apart", () => {
  test("a phone's HDR10 clip is HDR; an ordinary clip is not", async (ctx) => {
    if (!ready) ctx.skip();
    expect((await probe(hdr)).hdr).toBe(true);
    expect((await probe(sdr)).hdr).toBe(false);
  });
});
