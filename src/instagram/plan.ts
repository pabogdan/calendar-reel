/**
 * What an Instagram download suggests for a reel: a file name per item, an event for each night with stories that no
 * event covers, trips from places far from home, and the opening and dives from what reached the most people. Pure.
 */
import { DateTime } from "luxon";
import { nightDate } from "../shared/dates";
import { eventId, type Config, type Event, type ItemRef, type MediaItem, type Picks, type Trip } from "../shared/schema";
import type { IgItem } from "./read";

type Place = { lat: number; lon: number };
export type TripSuggestion = { trip: Trip; near: Place };

/** Further than this from home counts as away. */
const AWAY_KM = 100;
/** Places this many days apart, with no sign of home between, are one trip. */
const TRIP_GAP_DAYS = 3;
/** A jump this far between two places in a row starts a new trip, even without home between (one country to another). */
const JUMP_KM = 500;
const NAME_LENGTH = 40;
const DIVES = 5;

const baseName = (path: string) => path.split(/[\\/]/).pop()!;

/** IG_<kind>_<UTC time>_<Instagram's own name>: ingest reads the exact moment from it (see src/ingest/time.ts). */
export function igFileName(item: IgItem): string {
  const utc = DateTime.fromSeconds(item.at, { zone: "utc" }).toFormat("yyyyMMdd'T'HHmmss'Z'");
  return `IG_${item.kind}_${utc}_${baseName(item.uri)}`;
}

/** The night an item belongs to, the way ingest will place it: in a trip's zone during that trip, else at home. */
export function nightOf(item: IgItem, config: Config, trips: Trip[]): string {
  const utc = DateTime.fromSeconds(item.at, { zone: "utc" });
  const homeDate = utc.setZone(config.timezone).toISODate()!;
  const zone = trips.find((t) => t.timezone && t.from <= homeDate && homeDate <= t.to)?.timezone ?? config.timezone;
  return nightDate(utc.setZone(zone).toISO()!, config.nightEndsAt);
}

function shorten(text: string): string {
  const line = text.split("\n")[0].trim();
  if (line.length <= NAME_LENGTH) return line;
  let out = "";
  for (const word of line.split(/\s+/)) {
    const next = out ? `${out} ${word}` : word;
    if (next.length > NAME_LENGTH - 1) break;
    out = next;
  }
  return `${out || line.slice(0, NAME_LENGTH - 1)}…`;
}

const reachOf = (i: { reach?: number } | undefined) => i?.reach ?? -1;

/** A caption whose first line has a word besides @mentions and #hashtags: other people's handles alone name nothing. */
const names = (caption: string | undefined) => !!caption?.split("\n")[0].split(/\s+/).some((w) => w && !/^[@#]/.test(w));

/** One event (kind "story") per night of the reel's year with stories on it that none of `events` covers. */
export function suggestMoments(items: IgItem[], config: Config, trips: Trip[], events: Event[]): Event[] {
  const nights = new Map<string, IgItem[]>();
  for (const item of items) {
    if (item.kind !== "story") continue;
    const night = nightOf(item, config, trips);
    if (Number(night.slice(0, 4)) !== config.year) continue;
    if (events.some((e) => e.date <= night && night <= (e.until ?? e.date))) continue;
    nights.set(night, [...(nights.get(night) ?? []), item]);
  }
  return [...nights.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([date, stories]) => {
    const named = stories.filter((s) => names(s.caption)).sort((a, b) => reachOf(b) - reachOf(a))[0];
    const name = named ? shorten(named.caption!) : "Story";
    return { id: eventId({ date, name }), date, name, kind: "story" };
  });
}

function km(a: Place, b: Place): number {
  const rad = Math.PI / 180;
  const h = Math.sin(((b.lat - a.lat) * rad) / 2) ** 2
    + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(((b.lon - a.lon) * rad) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

const mean = (ps: Place[]): Place => ({ lat: ps.reduce((s, p) => s + p.lat, 0) / ps.length, lon: ps.reduce((s, p) => s + p.lon, 0) / ps.length });

const daysBetween = (a: string, b: string) => (Date.parse(b) - Date.parse(a)) / 86_400_000;

/**
 * Trips from the places items were filmed: home is where most of them were, and items far from it, close in time and
 * place with no item from home between, make one trip. Without a label or a time zone: `near` says where, for a person to name it.
 */
export function suggestTrips(items: IgItem[], config: Config): TripSuggestion[] {
  const placed = items.filter((i) => i.gps).sort((a, b) => a.at - b.at);
  if (!placed.length) return [];
  const cells = new Map<string, Place[]>();
  for (const i of placed) {
    const key = `${Math.round(i.gps!.lat)},${Math.round(i.gps!.lon)}`;
    cells.set(key, [...(cells.get(key) ?? []), i.gps!]);
  }
  const home = mean([...cells.values()].sort((a, b) => b.length - a.length)[0]);

  const out: { from: string; to: string; places: Place[] }[] = [];
  let open: (typeof out)[number] | undefined;
  for (const i of placed) {
    const day = nightOf(i, config, []);
    if (km(home, i.gps!) <= AWAY_KM) {
      open = undefined;
      continue;
    }
    if (open && daysBetween(open.to, day) <= TRIP_GAP_DAYS && km(open.places.at(-1)!, i.gps!) <= JUMP_KM) {
      open.to = day;
      open.places.push(i.gps!);
    } else {
      open = { from: day, to: day, places: [i.gps!] };
      out.push(open);
    }
  }
  return out
    .filter((t) => Number(t.from.slice(0, 4)) === config.year || Number(t.to.slice(0, 4)) === config.year)
    .map((t) => ({ trip: { from: t.from, to: t.to, kind: "other" }, near: mean(t.places) }));
}

/**
 * The opening and dives, where none were chosen yet: the opening is the Instagram clip that reached the most accounts,
 * the dives the next ones, one per event, in date order; the opening never shares an event with a dive. Only clips on an event's nights qualify (the reel dives into
 * squares). `byName`: the Instagram item behind each imported file, by file name.
 */
export function fillPicks(picks: Picks, events: Event[], media: MediaItem[], byName: Map<string, IgItem>, config: Config): Picks {
  if (picks.opening && picks.dives?.length) return picks;
  const all = [...events, ...picks.added];
  const eventOf = (m: MediaItem) => {
    const night = nightDate(m.takenAt, config.nightEndsAt);
    return all.find((e) => e.date <= night && night <= (e.until ?? e.date));
  };
  const ranked = media
    .filter((m) => m.type === "video" && byName.has(baseName(m.path)) && !picks.hidden.includes(m.id))
    .map((m) => ({ m, event: eventOf(m), ig: byName.get(baseName(m.path))! }))
    .filter((c): c is typeof c & { event: Event } => !!c.event)
    .sort((a, b) => reachOf(b.ig) - reachOf(a.ig) || (b.m.duration ?? 0) - (a.m.duration ?? 0));

  // An opening added to dives already chosen comes from a night none of them is from.
  const diveEvents = new Set((picks.dives ?? []).map((d) => media.find((m) => m.id === d.media)).map((m) => m && eventOf(m)?.id));
  const first = ranked.find((c) => !diveEvents.has(c.event.id));
  const opening: ItemRef | undefined = picks.opening ?? (first && { media: first.m.id });
  let dives = picks.dives;
  if (!dives?.length) {
    const openingMedia = media.find((m) => m.id === opening?.media);
    const used = new Set(openingMedia ? [eventOf(openingMedia)?.id] : []);
    const chosen: MediaItem[] = [];
    for (const c of ranked) {
      if (chosen.length === DIVES) break;
      if (used.has(c.event.id)) continue;
      used.add(c.event.id);
      chosen.push(c.m);
    }
    dives = chosen.sort((a, b) => Date.parse(a.takenAt) - Date.parse(b.takenAt)).map((m) => ({ media: m.id }));
  }
  return { ...picks, ...(opening ? { opening } : {}), ...(dives.length ? { dives } : {}) };
}
