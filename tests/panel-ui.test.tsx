import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import type { State } from "../src/server/state";
import { createApi } from "../src/picker/api";
import { EventPanel } from "../src/picker/EventPanel";
import type { GridCell } from "../src/shared/cells";
import { EMPTY_PICKS } from "../src/shared/schema";
import { config, ev, media } from "./helpers";

const fest = ev("2026-06-17", "Fest", { until: "2026-06-19" });
const solo = ev("2026-03-13", "Solo");
const clip = media("2026-06-18T21:00:00+02:00", { path: "/invented/folder/clip-one.mp4" });

const state = {
  config: config(),
  media: [clip],
  picks: EMPTY_PICKS,
  resolved: {
    events: [
      { event: fest, items: [{ media: clip.id }], feature: false, reviewed: true, days: {}, named: "no", covers: {} },
      { event: solo, items: [], feature: false, reviewed: true, days: {}, named: "no", covers: {} },
    ],
    warnings: [],
  },
} as unknown as State;
const cell = (date: string, id: string) => ({ date, row: 0, col: 0, eventIds: [id], today: false }) as GridCell;
const html = (c: GridCell) => renderToStaticMarkup(<EventPanel state={state} cell={c} api={createApi()} save={() => {}} />);

test("a festival's panel has a tab for each of its days; a one-day event has none", () => {
  const festival = html(cell("2026-06-18", fest.id));
  expect(festival.match(/class="day(?: on)?"/g)).toHaveLength(3);
  expect(festival).toContain("Wed 17 Jun");
  expect(festival).toContain("Fri 19 Jun");
  expect(html(cell("2026-03-13", solo.id))).not.toContain('class="day');
});

test("each clip in the list shows where its original file is", () => {
  expect(html(cell("2026-06-18", fest.id))).toMatch(/class="path"[^>]*>\/invented\/folder\/clip-one\.mp4</);
});

test("a day without an event offers the footage from around it and a way to make an event there", () => {
  const out = html({ date: "2026-06-22", row: 0, col: 0, eventIds: [], today: false } as GridCell);
  expect(out).toContain("Make an event on this day");
  expect(out).toContain("Footage within a week (1)");
  expect(out).toContain("Thu 18 Jun");
});

test("the square's cover is shown first, above the list, even when it is not the first clip", () => {
  const [first, second] = [media("2026-03-13T20:00:00+01:00", { type: "video", duration: 5 }), media("2026-03-13T21:00:00+01:00")];
  const withCover = {
    ...state,
    media: [first, second],
    resolved: { ...state.resolved, events: [{ event: solo, items: [{ media: first.id }, { media: second.id }], cover: second.id, feature: false, reviewed: true, days: {}, named: "no", covers: {} }] },
  } as unknown as State;
  const out = renderToStaticMarkup(<EventPanel state={withCover} cell={cell("2026-03-13", solo.id)} api={createApi()} save={() => {}} />);
  const player = out.slice(out.indexOf('class="player"'), out.indexOf('class="picked-list"'));
  expect(player).toContain(">Cover<");
  expect(player).toContain(`/media/${second.id}/large`);
  expect(player).not.toContain(`/media/${first.id}/large`);
  expect(out).toMatch(/disabled=""[^>]*>The cover</);
});

test("a cover that is no longer in the square's list is still shown, with a way to add it back", () => {
  const gone = media("2026-03-13T22:00:00+01:00");
  const orphan = {
    ...state,
    media: [gone],
    resolved: { ...state.resolved, events: [{ event: solo, items: [], cover: gone.id, feature: false, reviewed: true, days: {}, named: "no", covers: {} }] },
  } as unknown as State;
  const out = renderToStaticMarkup(<EventPanel state={orphan} cell={cell("2026-03-13", solo.id)} api={createApi()} save={() => {}} />);
  expect(out).toContain(`/media/${gone.id}/large`);
  expect(out).toContain("not in the list below");
  expect(out).toContain(">Add it<");
});

test("a square with many clips offers to remove them all, or just its photos or videos, and to add everything shown", () => {
  const clips = [media("2026-03-13T20:00:00+01:00", { type: "video", duration: 5 }), media("2026-03-13T20:10:00+01:00"), media("2026-03-13T20:20:00+01:00")];
  const extra = media("2026-03-13T20:30:00+01:00");
  const busy = {
    ...state,
    media: [...clips, extra],
    resolved: { ...state.resolved, events: [{ event: solo, items: clips.map((m) => ({ media: m.id })), feature: false, reviewed: true, days: {}, named: "no", covers: {} }] },
  } as unknown as State;
  const out = renderToStaticMarkup(<EventPanel state={busy} cell={cell("2026-03-13", solo.id)} api={createApi()} save={() => {}} />).replaceAll("<!-- -->", "");
  expect(out).toContain(">Remove all 3<");
  expect(out).toContain(">Remove the 2 photos<");
  expect(out).toContain(">Remove the 1 video<");
  expect(out).toContain(">Add all 1 shown<");
  expect(out).toContain("Shift+click");
});

test("each day of a multi-day event offers that day's footage, unless the whole event is asked for", () => {
  const other = media("2026-06-17T21:00:00+02:00", { path: "/invented/folder/day-one.jpg" });
  const both = { ...state, media: [clip, other] } as unknown as State;
  const out = renderToStaticMarkup(<EventPanel state={both} cell={cell("2026-06-18", fest.id)} api={createApi()} save={() => {}} />).replaceAll("<!-- -->", "");
  expect(out).toContain("Footage from Thu 18 Jun");
  expect(out).toContain("Show the whole event");
  const offered = out.slice(out.indexOf("Footage from"));
  expect(offered).toContain(`/media/${clip.id}/thumb`);
  expect(offered).not.toContain(`/media/${other.id}/thumb`);
});

test("an event's name is a box to rename it in", () => {
  expect(html(cell("2026-03-13", solo.id))).toMatch(/<h2><input[^>]*aria-label="Event name"[^>]*value="Solo"/);
});
