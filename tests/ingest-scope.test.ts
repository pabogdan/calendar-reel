import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeAll, describe, expect, test } from "vitest";
import { runIngest } from "../src/ingest/run";
import { walkMedia } from "../src/ingest/walk";
import { MediaItem } from "../src/shared/schema";

test("folders holding a .reelignore file are skipped with everything under them, and so are the folders named to skip", () => {
  const top = mkdtempSync(join(tmpdir(), "reel-walk-"));
  for (const d of ["Trips/2026", "Trips/2026/Day one", "Old/Deep", "Work"]) mkdirSync(join(top, d), { recursive: true });
  for (const f of ["Trips/2026/a.jpg", "Trips/2026/Day one/b.jpg", "Old/c.jpg", "Old/Deep/d.jpg", "Work/e.jpg", "f.jpg"]) writeFileSync(join(top, f), "x");
  writeFileSync(join(top, "Old", ".reelignore"), "");
  const found = [...walkMedia(top, [join(top, "WORK")])].map((p) => p.slice(top.length + 1).replace(/\\/g, "/")).sort();
  expect(found).toEqual(["Trips/2026/Day one/b.jpg", "Trips/2026/a.jpg", "f.jpg"]);
});

const hasFfmpeg = spawnSync("ffmpeg", ["-version"]).status === 0;
const still = (file: string) => spawnSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "color=c=red:s=32x32", "-frames:v", "1", file]);

describe.skipIf(!hasFfmpeg)("importing a whole photo library", () => {
  const library = mkdtempSync(join(tmpdir(), "reel-library-"));
  const ws = { root: join(library, "Reel") };
  const saved = () => MediaItem.array().parse(JSON.parse(readFileSync(join(ws.root, "media.json"), "utf8")));

  beforeAll(() => {
    mkdirSync(join(library, "Trips"), { recursive: true });
    mkdirSync(join(ws.root, "out"), { recursive: true });
    still(join(library, "Trips", "20260412_101500.png"));
    still(join(library, "Trips", "20230301_090000.png"));
    still(join(ws.root, "out", "20260601_120000.png"));   // the workspace's own files are never footage
    writeFileSync(join(ws.root, "reel.config.json"), JSON.stringify({ media: [library], timezone: "Europe/Amsterdam", year: 2026 }));
  }, 60_000);

  test("only the reel's year gets copies; the workspace inside the library is skipped", async () => {
    const report = await runIngest(ws);
    expect(saved().map((m) => m.path)).toEqual([join(library, "Trips", "20260412_101500.png")]);
    expect(report.added).toBe(1);
    expect(report.otherYear).toBe(1);
    expect(readdirSync(join(ws.root, "proxies"))).toHaveLength(1);
  }, 60_000);

  test("files from other years are remembered, so the next run does not read them again", async () => {
    const elsewhere = JSON.parse(readFileSync(join(ws.root, "elsewhere.json"), "utf8")) as Record<string, number>;
    expect(Object.values(elsewhere)).toEqual([2023]);
    const again = await runIngest(ws);
    expect(again).toMatchObject({ added: 0, kept: 1, otherYear: 1 });
    expect(existsSync(join(ws.root, "elsewhere.json"))).toBe(true);
  }, 60_000);
});

describe.skipIf(!hasFfmpeg)("copies from another year made by an earlier run", () => {
  const library = mkdtempSync(join(tmpdir(), "reel-earlier-"));
  const ws = { root: join(library, "Reel") };
  const config = (year: number) => writeFileSync(join(ws.root, "reel.config.json"), JSON.stringify({ media: [library], timezone: "Europe/Amsterdam", year }));

  test("are left out of media.json and remembered as another year's", async () => {
    mkdirSync(ws.root, { recursive: true });
    still(join(library, "20230301_090000.png"));
    still(join(library, "20260412_101500.png"));
    config(2023);   // stands in for a run made before only the reel's year was copied
    await runIngest(ws);
    config(2026);
    const report = await runIngest(ws);
    const media = MediaItem.array().parse(JSON.parse(readFileSync(join(ws.root, "media.json"), "utf8")));
    expect(media.map((m) => m.takenAt.slice(0, 4))).toEqual(["2026"]);
    expect(report).toMatchObject({ added: 1, kept: 0, otherYear: 1 });
    const elsewhere = JSON.parse(readFileSync(join(ws.root, "elsewhere.json"), "utf8")) as Record<string, number>;
    expect(Object.values(elsewhere).filter((y) => y === 2023)).toHaveLength(1);
  }, 60_000);
});

describe.skipIf(!hasFfmpeg)("progress while importing", () => {
  test("it checks every new file's year first, then copies the reel's year, counting both", async () => {
    const library = mkdtempSync(join(tmpdir(), "reel-progress-"));
    const ws = { root: join(library, "Reel") };
    mkdirSync(ws.root, { recursive: true });
    still(join(library, "20260412_101500.png"));
    still(join(library, "20260601_120000.png"));
    still(join(library, "20230301_090000.png"));
    writeFileSync(join(ws.root, "reel.config.json"), JSON.stringify({ media: [library], timezone: "Europe/Amsterdam", year: 2026 }));
    writeFileSync(join(library, "IMG_20190505_120000.jpg"), "not even a picture: its name says 2019, so it is never opened");
    const steps: { phase: string; done: number; total: number; work?: number; workDone?: number }[] = [];
    const report = await runIngest(ws, { onProgress: (p) => steps.push(p) });
    expect(report.skipped).toEqual([]);
    // First every new file is checked for its year, then only the reel's year is copied.
    const checked = steps.filter((s) => s.phase === "checking");
    expect(checked[0]).toMatchObject({ done: 0, total: 4 });
    expect(checked.at(-1)).toMatchObject({ done: 4, total: 4, otherYear: 2 });
    const copied = steps.filter((s) => s.phase === "copying");
    expect(copied[0]).toMatchObject({ done: 0, total: 2 });
    expect(copied.at(-1)).toMatchObject({ done: 2, total: 2, added: 2 });
    expect(copied.at(-1)!.workDone).toBe(copied.at(-1)!.work);
  }, 60_000);
});
