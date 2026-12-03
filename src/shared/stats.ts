/** The year's counts for the closing card. Counts only, never money. */
import { eachDay } from "./dates";
import { countryCodes, flagEmoji } from "./flags";
import type { Resolved } from "./resolve";
import type { Config, MediaItem, Trip } from "./schema";

/** `countries`: two-letter codes in the order first visited. `busiestMonth`: the month with the most events, when it has two or more. */
export type YearStats = {
  events: number;
  byKind: Record<string, number>;
  festivalDays: number;
  daysAbroad: number;
  trips: number;
  countries: string[];
  photos: number;
  videos: number;
  busiestMonth?: string;
};

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** `media`: the year's footage with the day each was taken; only its count by type is used. */
export function yearStats(resolved: Resolved, trips: Trip[], config: Config, media: { type: MediaItem["type"]; day: string }[] = []): YearStats {
  const first = `${config.year}-01-01`;
  const last = config.until ?? `${config.year}-12-31`;
  const inYear = (d: string) => first <= d && d <= last;
  // Trips made into events are counted as trips and countries, not as events.
  const events = resolved.events.map((r) => r.event).filter((e) => inYear(e.date) && e.kind !== "trip");
  const byKind: Record<string, number> = {};
  const perMonth = new Array<number>(12).fill(0);
  for (const e of events) {
    byKind[e.kind] = (byKind[e.kind] ?? 0) + 1;
    perMonth[Number(e.date.slice(5, 7)) - 1]++;
  }
  const most = Math.max(...perMonth);
  const festivalDays = events
    .filter((e) => e.kind === "festival")
    .reduce((n, e) => n + eachDay(e.date, e.until ?? e.date).filter(inYear).length, 0);
  const away = new Set<string>();
  const countries: string[] = [];
  let tripCount = 0;
  for (const t of [...trips].sort((a, b) => a.from.localeCompare(b.from))) {
    const days = eachDay(t.from, t.to).filter(inYear);
    if (!days.length) continue;
    tripCount++;
    days.forEach((d) => away.add(d));
    for (const c of countryCodes(t.label)) if (!countries.includes(c)) countries.push(c);
  }
  const shot = media.filter((m) => inYear(m.day));
  return {
    events: events.length,
    byKind,
    festivalDays,
    daysAbroad: away.size,
    trips: tripCount,
    countries,
    photos: shot.filter((m) => m.type === "photo").length,
    videos: shot.filter((m) => m.type === "video").length,
    ...(most >= 2 ? { busiestMonth: MONTHS[perMonth.indexOf(most)] } : {}),
  };
}

/**
 * Kinds named on their own line, with their singular and plural, when the year had other kinds too; other kinds count only
 * towards the events.
 */
const KIND_WORDS: Record<string, [string, string]> = { concert: ["concert", "concerts"], comedy: ["comedy show", "comedy shows"] };

const plural = (n: number, one: string, many: string) => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;

export function closingText(stats: YearStats, config: Config): string {
  if (config.closing) return config.closing;
  const parts = [
    stats.events && plural(stats.events, "event", "events"),
    ...Object.entries(KIND_WORDS).map(([kind, [one, many]]) => stats.byKind[kind] < stats.events && stats.byKind[kind] && plural(stats.byKind[kind], one, many)),
    stats.festivalDays && plural(stats.festivalDays, "festival day", "festival days"),
    stats.daysAbroad && plural(stats.daysAbroad, "day abroad", "days abroad"),
    stats.countries.length && plural(stats.countries.length, "country", "countries"),
    stats.countries.map(flagEmoji).join(""),
    stats.trips && plural(stats.trips, "trip", "trips"),
    stats.photos && plural(stats.photos, "photo", "photos"),
    stats.videos && plural(stats.videos, "video", "videos"),
    stats.busiestMonth && `busiest: ${stats.busiestMonth}`,
  ].filter(Boolean);
  return [String(config.year), ...parts].join(" · ");
}
