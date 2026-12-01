/** The year's counts for the closing card. Counts only, never money. */
import { eachDay } from "./dates";
import type { Resolved } from "./resolve";
import type { Config, Trip } from "./schema";

export type YearStats = { events: number; festivalDays: number; daysAbroad: number; trips: number };

export function yearStats(resolved: Resolved, trips: Trip[], config: Config): YearStats {
  const first = `${config.year}-01-01`;
  const last = config.until ?? `${config.year}-12-31`;
  const inYear = (d: string) => first <= d && d <= last;
  const events = resolved.events.map((r) => r.event).filter((e) => inYear(e.date));
  const festivalDays = events
    .filter((e) => e.kind === "festival")
    .reduce((n, e) => n + eachDay(e.date, e.until ?? e.date).filter(inYear).length, 0);
  const away = new Set<string>();
  let tripCount = 0;
  for (const t of trips) {
    const days = eachDay(t.from, t.to).filter(inYear);
    if (days.length) tripCount++;
    days.forEach((d) => away.add(d));
  }
  return { events: events.length, festivalDays, daysAbroad: away.size, trips: tripCount };
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export function closingText(stats: YearStats, config: Config): string {
  if (config.closing) return config.closing;
  const parts = [
    stats.events && plural(stats.events, "event", "events"),
    stats.festivalDays && plural(stats.festivalDays, "festival day", "festival days"),
    stats.daysAbroad && plural(stats.daysAbroad, "day abroad", "days abroad"),
  ].filter(Boolean);
  return [String(config.year), ...parts].join(" · ");
}
