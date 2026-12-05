import { expect, test } from "vitest";
import { closingCamera } from "../src/shared/camera";
import { buildCells } from "../src/shared/cells";
import type { Resolved } from "../src/shared/resolve";
import { buildStoryboard, TILT } from "../src/shared/storyboard";
import { config, ev } from "./helpers";

const events = Array.from({ length: 12 }, (_, i) => ev(`2026-${String(i + 1).padStart(2, "0")}-15`, `E${i}`));

function board(nFeatured: number, opening = true, over = {}, openingDate?: string) {
  const resolved: Resolved = {
    events: events.concat(nFeatured > 12 ? Array.from({ length: nFeatured - 12 }, (_, i) => ev(`2026-12-${String((i % 28) + 1).padStart(2, "0")}`, `X${i}`)) : [])
      .map((event, i) => ({ event, items: [{ media: `m${i}` }], feature: i < nFeatured, reviewed: true, days: {}, named: i < nFeatured ? "own" : "no", covers: {} })),
    opening: opening ? { media: "m3", eventId: events[3].id, date: openingDate ?? events[3].date } : undefined,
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

test("the opening holds on the opening event's square, then the camera rises to the fly-over's tilt at the start of January", () => {
  const sb = board(4);
  const [opening, pullback, flyover] = sb.shots;
  expect(opening.frames).toBe(60);
  expect(pullback.frames).toBe(75);
  expect(opening.keys[0].camera).toMatchObject({ row: 15.5, col: 2.5, tilt: 0 });   // 15 April 2026: row 15, Wednesday
  expect(pullback.keys.at(-1)!.camera).toEqual(flyover.keys[0].camera);
  expect(flyover.keys[0].camera).toMatchObject({ row: 3.5, tilt: TILT });   // January fills the near part of the screen
});

test("the flyover runs over every week", () => {
  const fly = board(4).shots[2];
  expect(fly.keys.at(-1)!.camera.row).toBe(52.5);
  expect(fly.keys.at(-1)!.frame).toBe(fly.frames);
  expect(fly.keys.every((k) => k.camera.tilt === TILT)).toBe(true);
});

test("the camera never stops: the flyover is one constant move", () => {
  const fly = board(3).shots[2];
  expect(fly.keys).toHaveLength(2);
  expect(fly.keys[1]).toMatchObject({ frame: fly.frames, camera: { row: 52.5 } });
});

test("a name comes up 3.7 s before its week passes and is gone 0.4 s before", () => {
  // 15 March 2026 is a Sunday in row 10: the camera passes row 10.5 at 135 + round(720 * 7 / 49) = 238, too soon after
  // the fly-over starts at 135 for the full 3.7 s, so the name comes up as it starts
  const c = board(3).captions.find((c) => c.text === "E2")!;
  expect(c).toMatchObject({ start: 135, row: 10 });
  expect(c.start + c.frames).toBe(238 - 12);
});

test("a name carries its event's kind, so it can be marked in that kind's colour", () => {
  expect(board(3).captions.find((c) => c.text === "E2")!.kind).toBe("concert");
});

test("a name in the first weeks is dropped rather than flashed", () => {
  // E0 (15 January) is passed at the very start; E1 (15 February, row 6) still gets 32 frames
  const caps = board(3).captions;
  expect(caps.map((c) => c.text)).toEqual(["E1", "E2"]);
  expect(caps[0]).toMatchObject({ start: 135, frames: 32 });
});

test("names sit on their weekday's side, and a name on screen with the previous one takes the other side", () => {
  // E1 and E2 are both Sundays (right) and overlap in time, so E2 moves left
  expect(board(3).captions.map((c) => c.side)).toEqual(["right", "left"]);
});

test("Monday to Wednesday sit left, Friday to Sunday right, Thursdays alternate", () => {
  const picked = [ev("2026-03-02", "Mon"), ev("2026-06-04", "Thu"), ev("2026-09-05", "Sat")];
  const resolved: Resolved = {
    events: picked.map((event, i) => ({ event, items: [{ media: `m${i}` }], feature: true, reviewed: true, days: {}, named: "own", covers: {} })),
    warnings: [],
  };
  const c = config();
  const sb = buildStoryboard(resolved, buildCells(2026, resolved, [], c, "2026-12-01"), c);
  expect(sb.captions.map((x) => [x.text, x.side])).toEqual([["Mon", "left"], ["Thu", "right"], ["Sat", "right"]]);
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

test("the strip is seen from straight above with the whole year in view, on the right of the frame", () => {
  const strip = board(4).shots.at(-1)!;
  expect(strip.frames).toBe(180);   // six seconds: time to read the counts beside it
  expect(strip.keys[0].camera).toEqual(closingCamera(53, { width: 1080, height: 1920 }));
  expect(strip.keys[0].camera.tilt).toBe(0);
});

test("at 120 bpm with the first beat at 0.1 s every later shot starts on a beat", () => {
  const sb = board(4, true, { tempo: { bpm: 120, offset: 0.1 } });
  for (const s of sb.shots.slice(1)) expect((s.start - 3) % 15).toBe(0);
  expect(sb.totalFrames).toBe(1050);
  sb.shots.forEach((s) => expect(s.keys.at(-1)!.frame).toBe(s.frames));
});

test("however many names come close together, two on the same side are never on screen at once", () => {
  const sundays = ["2026-05-03", "2026-05-10", "2026-05-17", "2026-05-24", "2026-05-31"].map((d, i) => ev(d, `S${i}`));
  const resolved: Resolved = {
    events: sundays.map((event, i) => ({ event, items: [{ media: `m${i}` }], feature: true, reviewed: true, days: {}, named: "own", covers: {} })),
    warnings: [],
  };
  const c = config();
  const caps = buildStoryboard(resolved, buildCells(2026, resolved, [], c, "2026-12-01"), c).captions;
  expect(caps.length).toBeGreaterThanOrEqual(3);
  for (const a of caps) for (const b of caps) {
    if (a !== b && a.side === b.side && a.start <= b.start) expect(a.start + a.frames).toBeLessThanOrEqual(b.start);
  }
  expect(caps.every((x) => x.frames >= 30)).toBe(true);
});

test("the opening starts from the square of its own day", () => {
  const sb = board(4, true, {}, "2026-04-16");
  expect(sb.shots[0].keys[0].camera).toMatchObject({ row: 15.5, col: 3.5, tilt: 0 });   // 16 April 2026: row 15, Thursday
});

function withClips(opening: Resolved["opening"], dives: NonNullable<Resolved["dives"]>, over = {}) {
  const resolved: Resolved = {
    events: events.map((event, i) => ({ event, items: [{ media: `m${i}` }], feature: i % 2 === 0, reviewed: true, days: {}, named: i % 2 === 0 ? "own" : "no", covers: {} })),
    opening,
    dives,
    warnings: [],
  };
  const c = config(over);
  return buildStoryboard(resolved, buildCells(2026, resolved, [], c, "2026-12-01"), c);
}
const flown = (sb: ReturnType<typeof board>) => sb.shots.filter((s) => s.type === "flyover").reduce((n, s) => n + s.frames, 0);

test("a trimmed opening plays for its trimmed length, and the reel grows by what it adds", () => {
  const sb = withClips({ media: "m3", in: 2, out: 7, eventId: events[3].id, date: events[3].date }, []);
  expect(sb.shots[0]).toMatchObject({ type: "opening", frames: 150 });
  expect(sb.totalFrames).toBe(1050 + 90);
  expect(flown(sb)).toBe(flown(board(4)));
});

test("an opening is held for one to ten seconds, and two when it is not trimmed", () => {
  expect(withClips({ media: "m3", in: 0, out: 0.2, eventId: events[3].id, date: events[3].date }, []).shots[0].frames).toBe(30);
  expect(withClips({ media: "m3", in: 0, out: 40, eventId: events[3].id, date: events[3].date }, []).shots[0].frames).toBe(300);
  expect(withClips({ media: "m3", eventId: events[3].id, date: events[3].date }, []).shots[0].frames).toBe(60);
});

test("the camera dives into each chosen clip's square on the way, in date order, and flies on at the same pace", () => {
  const dives = [
    { media: "m7", in: 1, out: 4, eventId: events[7].id, date: events[7].date },
    { media: "m4", eventId: events[4].id, date: events[4].date },
  ];
  const sb = withClips(undefined, dives);
  expect(sb.shots.map((s) => s.type)).toEqual(["flyover", "dive", "flyover", "dive", "flyover", "fade", "strip"]);
  sb.shots.forEach((s, i) => expect(s.start).toBe(i === 0 ? 0 : sb.shots[i - 1].start + sb.shots[i - 1].frames));
  const [may, august] = sb.shots.filter((s) => s.type === "dive");
  expect(may.clip?.media).toBe("m4");
  expect(august.clip?.media).toBe("m7");
  // In (1.2 s), the clip (3 s untrimmed, else its trim), out (1.2 s).
  expect(may.frames).toBe(36 + 90 + 36);
  expect(august.frames).toBe(36 + 90 + 36);
  expect(sb.totalFrames).toBe(1050 + may.frames + august.frames);
  expect(flown(sb)).toBe(flown(board(4, false)));
});

test("a dive leaves the fly-over where it is, goes down into the square from straight above, and comes back", () => {
  const sb = withClips(undefined, [{ media: "m4", eventId: events[4].id, date: "2026-05-15" }]);
  const [before, dive, after] = sb.shots;
  const row = 19.5;   // 15 May 2026: row 19, a Friday
  expect(before.keys.at(-1)!.camera).toMatchObject({ row, col: 3.5, tilt: TILT });
  expect(dive.keys.map((k) => k.camera)).toEqual([
    before.keys.at(-1)!.camera,
    { row, col: 4.5, rowsVisible: 0.55, tilt: 0 },
    { row, col: 4.5, rowsVisible: 0.55, tilt: 0 },
    before.keys.at(-1)!.camera,
  ]);
  expect(after.keys[0].camera).toEqual(before.keys.at(-1)!.camera);
});

test("no fly-over name is on screen during a dive", () => {
  const sb = withClips(undefined, [{ media: "m4", eventId: events[4].id, date: events[4].date }, { media: "m6", eventId: events[6].id, date: events[6].date }]);
  expect(sb.captions.length).toBeGreaterThan(0);
  for (const d of sb.shots.filter((s) => s.type === "dive")) {
    for (const c of sb.captions) expect(c.start + c.frames <= d.start || c.start >= d.start + d.frames).toBe(true);
  }
});
