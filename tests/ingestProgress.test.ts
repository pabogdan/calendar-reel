import { mkdtempSync, writeFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { createApp } from "../src/server/app";
import { describe as say, fraction, isStale, timeLeft, type IngestProgress } from "../src/shared/ingestProgress";

const at = (iso: string) => Date.parse(iso);
const reading: IngestProgress = {
  phase: "checking", found: 20000, done: 1000, total: 8000, added: 0, otherYear: 600,
  startedAt: "2026-12-03T08:00:00Z", phaseSince: "2026-12-03T08:10:00Z", updatedAt: "2026-12-03T08:20:00Z",
};
const copying: IngestProgress = {
  ...reading, phase: "copying", done: 300, total: 400, added: 300, work: 4000, workDone: 1000,
};

test("time left follows the pace so far: 1,000 files checked in 10 minutes leaves 70 minutes for 7,000 more", () => {
  expect(timeLeft(reading, at("2026-12-03T08:20:00Z"))).toBe("about 70 min left, then copying");
  expect(timeLeft({ ...reading, done: 6000 }, at("2026-12-03T08:20:00Z"))).toBe("about 3 min left, then copying");
  expect(timeLeft({ ...reading, done: 500, phaseSince: "2026-12-03T06:00:00Z" }, at("2026-12-03T08:20:00Z"))).toBe("about 35.0 h left, then copying");
  expect(timeLeft({ ...reading, done: 2 }, at("2026-12-03T08:20:00Z"))).toBeUndefined();
});

test("copying goes by seconds of video, not files: three quarters of the files can be a quarter of the work", () => {
  expect(fraction(copying)).toBe(0.25);
  expect(timeLeft(copying, at("2026-12-03T08:20:00Z"))).toBe("about 30 min left");
});

test("one line says where the import is", () => {
  const now = at("2026-12-03T08:20:00Z");
  expect(say(reading, now)).toBe("Checking the year of 1,000 of 8,000 new files (12%): 0 added, 600 from other years · about 70 min left, then copying");
  expect(say(copying, now)).toBe("Copying 300 of 400 files from this year (25%): 300 added, 600 from other years · about 30 min left");
  expect(say({ ...copying, phase: "stopped", stoppedIn: "copying" }, now)).toBe("Import stopped while copying 300 of 400 files from this year: 300 added, 600 from other years");
  expect(say({ ...reading, phase: "looking", found: 12000 }, now)).toBe("Looking through the folders: 12,000 photos and videos so far");
  expect(say({ ...copying, phase: "finished" }, now)).toBe("Import finished: 300 added, 600 from other years");
});

test("a run that has said nothing for a minute while not finished has stopped", () => {
  expect(isStale(reading, at("2026-12-03T08:20:30Z"))).toBe(false);
  expect(isStale(reading, at("2026-12-03T08:21:30Z"))).toBe(true);
  expect(isStale({ ...reading, phase: "finished" }, at("2026-12-03T09:00:00Z"))).toBe(false);
});

test("the server passes the import's progress on, and nothing when there is none", async () => {
  const root = mkdtempSync(join(tmpdir(), "reel-ingest-progress-"));
  writeFileSync(join(root, "reel.config.json"), JSON.stringify({ media: [], timezone: "Europe/Amsterdam", year: 2026 }));
  const srv = createApp({ root }, { publicUrl: "http://x", today: "2026-12-01" }).listen(0, "127.0.0.1");
  await new Promise((r) => srv.once("listening", r));
  const url = `http://127.0.0.1:${(srv.address() as AddressInfo).port}/api/ingest`;
  try {
    expect(await (await fetch(url)).json()).toEqual({});
    const old = { ...reading, updatedAt: "2026-01-01T00:00:00Z" };
    writeFileSync(join(root, "ingest-progress.json"), JSON.stringify(old));
    expect(await (await fetch(url)).json()).toEqual({ progress: old, stale: true });
    writeFileSync(join(root, "ingest-progress.json"), "{ half written");
    expect(await (await fetch(url)).json()).toEqual({});
  } finally {
    srv.close();
  }
});
