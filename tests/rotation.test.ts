import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { createApi } from "../src/picker/api";
import { EventPanel } from "../src/picker/EventPanel";
import { loadState, reelData, type State } from "../src/server/state";
import type { GridCell } from "../src/shared/cells";
import { rotateMedia } from "../src/shared/picksOps";
import { turnOf, turnTransform } from "../src/shared/rotation";
import { EMPTY_PICKS, Picks } from "../src/shared/schema";
import { config, ev, media } from "./helpers";

test("quarter turns add up either way round, and a full turn leaves nothing behind", () => {
  const once = rotateMedia(EMPTY_PICKS, "m1", 90);
  expect(once.rotations).toEqual({ m1: 90 });
  expect(rotateMedia(once, "m1", 90).rotations).toEqual({ m1: 180 });
  expect(rotateMedia(EMPTY_PICKS, "m1", -90).rotations).toEqual({ m1: 270 });
  expect(rotateMedia(once, "m1", -90)).toEqual(EMPTY_PICKS);
  const two = rotateMedia(once, "m2", -90);
  expect(two.rotations).toEqual({ m1: 90, m2: 270 });
  expect(turnOf(two, "m3")).toBe(0);
});

test("only quarter turns can be saved", () => {
  expect(Picks.safeParse({ ...EMPTY_PICKS, rotations: { m1: 90 } }).success).toBe(true);
  expect(Picks.safeParse({ ...EMPTY_PICKS, rotations: { m1: 45 } }).success).toBe(false);
});

test("a turn fits a square exactly, and shrinks a quarter-turned picture to fit a box of its own shape", () => {
  expect(turnTransform(0)).toBeUndefined();
  expect(turnTransform(90)).toBe("rotate(90deg)");
  expect(turnTransform(180, 16 / 9)).toBe("rotate(180deg)");
  expect(turnTransform(270, 16 / 9)).toBe("rotate(270deg) scale(0.5625)");
  expect(turnTransform(90, 9 / 16)).toBe("rotate(90deg) scale(0.5625)");
});

test("the reel turns footage the owner turned, and only that", () => {
  const root = mkdtempSync(join(tmpdir(), "reel-turn-"));
  const a = media("2026-03-13T21:00:00+01:00");
  const b = media("2026-03-13T21:05:00+01:00");
  writeFileSync(join(root, "reel.config.json"), JSON.stringify({ media: [], timezone: "Europe/Amsterdam", year: 2026 }));
  writeFileSync(join(root, "events.json"), "[]");
  writeFileSync(join(root, "media.json"), JSON.stringify([a, b]));
  const data = reelData(loadState({ root }, "2026-12-01", rotateMedia(EMPTY_PICKS, a.id, 90)), "http://x");
  expect(data.media[a.id].turn).toBe(90);
  expect(data.media[b.id]).not.toHaveProperty("turn");
});

test("the reel knows each item's upright shape, before any turn the owner made", () => {
  const root = mkdtempSync(join(tmpdir(), "reel-shape-"));
  const wide = media("2026-03-13T21:00:00+01:00", { width: 1920, height: 1080, rotation: 0 });
  const tall = media("2026-03-13T21:05:00+01:00", { width: 1080, height: 1920, rotation: 90 });   // stored sideways: the size is upright
  writeFileSync(join(root, "reel.config.json"), JSON.stringify({ media: [], timezone: "Europe/Amsterdam", year: 2026 }));
  writeFileSync(join(root, "events.json"), "[]");
  writeFileSync(join(root, "media.json"), JSON.stringify([wide, tall]));
  const data = reelData(loadState({ root }, "2026-12-01", rotateMedia(EMPTY_PICKS, wide.id, 90)), "http://x");
  expect(data.media[wide.id].aspect).toBeCloseTo(16 / 9, 4);
  expect(data.media[tall.id].aspect).toBeCloseTo(9 / 16, 4);
});

test("each clip in a square's list can be turned either way, and says when it is turned", () => {
  const fest = ev("2026-06-17", "Fest");
  const clip = media("2026-06-17T21:00:00+02:00", { path: "/invented/clip.mp4" });
  const state = (picks: Picks) => ({
    config: config(), media: [clip], picks,
    resolved: { events: [{ event: fest, items: [{ media: clip.id }], feature: false, reviewed: true, days: {}, named: "no", covers: {} }], warnings: [] },
  }) as unknown as State;
  const cell = { date: "2026-06-17", row: 0, col: 0, eventIds: [fest.id], today: false } as GridCell;
  const html = (picks: Picks) => renderToStaticMarkup(createElement(EventPanel, { state: state(picks), cell, api: createApi(), save: () => {} }));
  const plain = html(EMPTY_PICKS);
  expect(plain).toContain("⟲");
  expect(plain).toContain("⟳");
  expect(plain).not.toContain("turned");
  const turned = html(rotateMedia(EMPTY_PICKS, clip.id, 90));
  expect(turned).toContain("turned 90°");
  expect(turned).toContain("transform:rotate(90deg)");
});
