import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { createApp } from "../src/server/app";
import { scanBed } from "../src/server/bedScan";
import { BedItem } from "../src/shared/schema";
import { media } from "./helpers";

const hasFfmpeg = spawnSync("ffmpeg", ["-version"]).status === 0;
const still = (file: string, colour: string) =>
  spawnSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", `color=c=${colour}:s=32x32`, "-frames:v", "1", file]);

describe.skipIf(!hasFfmpeg)("stills for the bed folders", () => {
  const root = mkdtempSync(join(tmpdir(), "reel-bed-"));
  const folder = join(root, "City walks");
  const imported = join(folder, "20260412_101500.png");
  const known = media("2026-04-12T10:15:00+02:00", { path: imported, files: { thumb: "k/thumb.jpg", posters: [] } });
  const saved = () => BedItem.array().parse(JSON.parse(readFileSync(join(root, "bed.json"), "utf8")));

  beforeAll(() => {
    mkdirSync(folder, { recursive: true });
    mkdirSync(join(root, "proxies", "k"), { recursive: true });
    still(imported, "red");
    still(join(folder, "20260601_120000.png"), "blue");
    still(join(folder, "20250601_120000.png"), "green");
    still(join(folder, "plain.png"), "white");
    writeFileSync(join(root, "proxies", "k", "thumb.jpg"), "x");
    writeFileSync(join(root, "reel.config.json"), JSON.stringify({ media: [], timezone: "Europe/Amsterdam", year: 2026 }));
    writeFileSync(join(root, "media.json"), JSON.stringify([known]));
  }, 60_000);

  test("a bed folder gets one still per file, reusing imported ones", async () => {
    const { items, missing } = await scanBed({ root }, [folder]);
    expect(missing).toEqual([]);
    expect(items).toHaveLength(4);
    expect(items.find((i) => i.path === imported)).toMatchObject({ id: known.id, thumb: "k/thumb.jpg", day: "2026-04-12" });
    for (const i of items) expect(existsSync(join(root, "proxies", i.thumb))).toBe(true);
    expect(saved()).toHaveLength(4);
  }, 60_000);

  test("a file dated only by its file has no day; one from another year keeps its own", async () => {
    const { items } = await scanBed({ root }, [folder]);
    expect(items.find((i) => i.path.endsWith("plain.png"))!.day).toBeUndefined();
    expect(items.find((i) => i.path.endsWith("20250601_120000.png"))!.day).toBe("2025-06-01");
  }, 60_000);

  test("an unplugged folder keeps its stills and is reported missing", async () => {
    renameSync(folder, `${folder} (away)`);
    try {
      const { items, missing } = await scanBed({ root }, [folder]);
      expect(missing).toEqual([folder]);
      expect(items).toHaveLength(4);
    } finally {
      renameSync(`${folder} (away)`, folder);
    }
  }, 60_000);

  describe("the reel's bed", () => {
    let base = "";
    let close = () => {};
    beforeAll(async () => {
      await scanBed({ root }, [folder]);
      const items = saved();
      const hiddenId = items.find((i) => i.path.endsWith("20260601_120000.png"))!.id;
      writeFileSync(join(root, "events.json"), "[]");
      writeFileSync(join(root, "picks.json"), JSON.stringify({ events: {}, hidden: [hiddenId], added: [], bed: { folders: [folder], seed: 3 } }));
      const srv = createApp({ root }, { publicUrl: "http://x", today: "2026-12-01" }).listen(0, "127.0.0.1");
      await new Promise((r) => srv.once("listening", r));
      base = `http://127.0.0.1:${(srv.address() as AddressInfo).port}`;
      close = () => srv.close();
    }, 60_000);
    afterAll(() => close());

    test("with bed folders, the reel's bed holds only this year's or undated footage from them, never hidden footage", async () => {
      const reel = await (await fetch(`${base}/api/reel`)).json();
      const paths = Object.keys(reel.bed).map((id) => saved().find((i) => i.id === id)!.path.split(/[\\/]/).pop()).sort();
      expect(paths).toEqual(["20260412_101500.png", "plain.png"]);
      expect(reel.bedSeed).toBe(3);
      const thumb = await fetch(reel.bed[known.id].thumb.replace("http://x", base));
      expect(thumb.status).toBe(200);
    });

    test("without bed folders, the reel has no bed list", async () => {
      writeFileSync(join(root, "picks.json"), JSON.stringify({ events: {}, hidden: [], added: [] }));
      const reel = await (await fetch(`${base}/api/reel`)).json();
      expect(reel.bed).toBeUndefined();
    });
  });
});

test("a bed folder that does not exist is reported missing straight away, before any scan", async () => {
  const root = mkdtempSync(join(tmpdir(), "reel-bed-missing-"));
  const gone = join(root, "Not here");
  writeFileSync(join(root, "reel.config.json"), JSON.stringify({ media: [], timezone: "Europe/Amsterdam", year: 2026 }));
  writeFileSync(join(root, "events.json"), "[]");
  writeFileSync(join(root, "picks.json"), JSON.stringify({ events: {}, hidden: [], added: [], bed: { folders: [gone], seed: 0 } }));
  const srv = createApp({ root }, { publicUrl: "http://x", today: "2026-12-01" }).listen(0, "127.0.0.1");
  await new Promise((r) => srv.once("listening", r));
  try {
    const bed = await (await fetch(`http://127.0.0.1:${(srv.address() as AddressInfo).port}/api/bed`)).json();
    expect(bed.missing).toEqual([gone]);
    expect(bed.items).toEqual([]);
  } finally {
    srv.close();
  }
});
