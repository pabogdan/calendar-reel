import { expect, test } from "vitest";
import { buildCells } from "../src/shared/cells";
import type { Resolved } from "../src/shared/resolve";
import { buildStoryboard } from "../src/shared/storyboard";
import { config, ev } from "./helpers";

const events = Array.from({ length: 12 }, (_, i) => ev(`2026-${String(i + 1).padStart(2, "0")}-15`, `E${i}`));

function board(nFeatured: number, opening = true, over = {}) {
  const resolved: Resolved = {
    events: events.concat(nFeatured > 12 ? Array.from({ length: nFeatured - 12 }, (_, i) => ev(`2026-12-${String((i % 28) + 1).padStart(2, "0")}`, `X${i}`)) : [])
      .map((event, i) => ({ event, items: [{ media: `m${i}` }], feature: i < nFeatured, reviewed: true })),
    opening: opening ? { media: "m3", eventId: events[3].id } : undefined,
    warnings: [],
  };
  const c = config(over);
  return buildStoryboard(resolved, buildCells(2026, resolved, [], c, "2026-12-01"), c);
}

test("a full storyboard is exactly maxSeconds long", () => {
  expect(board(4).totalFrames).toBe(35 * 30);
});

test("shots come in the agreed order and follow each other without gaps", () => {
  const sb = board(4);
  expect(sb.shots.map((s) => s.type)).toEqual(["opening", "pullback", "flyover", "fade", "strip"]);
  sb.shots.forEach((s, i) => expect(s.start).toBe(i === 0 ? 0 : sb.shots[i - 1].start + sb.shots[i - 1].frames));
  expect(sb.shots.at(-1)!.start + sb.shots.at(-1)!.frames).toBe(sb.totalFrames);
});

test("the opening holds on the opening event's square, then the camera rises to 65 degrees at the start of January", () => {
  const sb = board(4);
  const [opening, pullback, flyover] = sb.shots;
  expect(opening.frames).toBe(60);
  expect(pullback.frames).toBe(75);
  expect(opening.keys[0].camera).toMatchObject({ row: 15.5, col: 2.5, tilt: 0 });   // 15 April 2026: row 15, Wednesday
  expect(pullback.keys.at(-1)!.camera).toEqual(flyover.keys[0].camera);
  expect(flyover.keys[0].camera).toMatchObject({ row: 3.5, tilt: 65 });   // January fills the near part of the screen
});

test("the flyover runs over every week", () => {
  const fly = board(4).shots[2];
  expect(fly.keys.at(-1)!.camera.row).toBe(52.5);
  expect(fly.keys.at(-1)!.frame).toBe(fly.frames);
  expect(fly.keys.every((k) => k.camera.tilt === 65)).toBe(true);
});

test("each featured event gets a 24-frame hold and a caption", () => {
  const sb = board(3);
  const fly = sb.shots[2];
  const holds = fly.keys.slice(1).filter((k, i) => k.camera.row === fly.keys[i].camera.row);
  expect(holds).toHaveLength(3);
  expect(sb.captions.map((c) => c.text)).toEqual(["E0", "E1", "E2"]);
  expect(sb.captions.every((c) => c.frames === 24)).toBe(true);
});

test("captions can be switched off", () => {
  expect(board(3, true, { captions: false }).captions).toEqual([]);
});

test("thirty featured events still fit in the length", () => {
  const sb = board(30);
  expect(sb.totalFrames).toBe(1050);
  expect(sb.shots[2].frames).toBeGreaterThanOrEqual(450);
});

test("without an opening the reel starts with the flyover", () => {
  const sb = board(4, false);
  expect(sb.shots.map((s) => s.type)).toEqual(["flyover", "fade", "strip"]);
  expect(sb.totalFrames).toBe(1050);
});

test("the strip is seen from straight above with the whole year in view", () => {
  const strip = board(4).shots.at(-1)!;
  expect(strip.frames).toBe(120);
  expect(strip.keys[0].camera).toMatchObject({ tilt: 0, row: 26.5, col: 3.5 });
});

test("at 120 bpm with the first beat at 0.1 s every later shot starts on a beat", () => {
  const sb = board(4, true, { tempo: { bpm: 120, offset: 0.1 } });
  for (const s of sb.shots.slice(1)) expect((s.start - 3) % 15).toBe(0);
  expect(sb.totalFrames).toBe(1050);
  sb.shots.forEach((s) => expect(s.keys.at(-1)!.frame).toBe(s.frames));
});
