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
