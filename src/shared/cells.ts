/** One cell per day of the year, carrying what the grid needs to draw it. */
import { eachDay } from "./dates";
import { cellOf } from "./grid";
import type { Resolved } from "./resolve";
import type { Config, Trip } from "./schema";

export type GridCell = {
  date: string;
  row: number;
  col: number;
  eventIds: string[];
  color?: string;
  /** `label`: the trip's own words, such as its countries. */
  trip?: { kind: Trip["kind"]; key: string; label?: string };
  today: boolean;
};

export function buildCells(year: number, resolved: Resolved, trips: Trip[], config: Config, today: string): GridCell[] {
  const events = new Map<string, string[]>();
  const colours = new Map<string, string>();
  for (const { event } of resolved.events) {
    for (const day of eachDay(event.date, event.until ?? event.date)) {
      if (!events.has(day)) colours.set(day, config.kinds[event.kind] ?? config.kinds.other);
      events.set(day, [...(events.get(day) ?? []), event.id]);
    }
  }
  const away = new Map<string, GridCell["trip"]>();
  for (const t of trips) for (const day of eachDay(t.from, t.to)) away.set(day, { kind: t.kind, key: `${t.from}/${t.to}`, ...(t.label ? { label: t.label } : {}) });

  return eachDay(`${year}-01-01`, `${year}-12-31`).map((date) => ({
    date,
    ...cellOf(date, year),
    eventIds: events.get(date) ?? [],
    color: colours.get(date),
    trip: away.get(date),
    today: date === today,
  }));
}
