/** Everything the picker and the reel need, computed from the workspace files. */
import { z } from "zod";
import { framesDirOf } from "../backdrop/make";
import type { BedReach } from "../shared/bed";
import { bedPool } from "../shared/bedPool";
import { buildCells, type GridCell } from "../shared/cells";
import { nightDate } from "../shared/dates";
import { turnOf, type Turn } from "../shared/rotation";
import { matchMedia, type MatchResult } from "../shared/match";
import { resolvePicks, type Resolved } from "../shared/resolve";
import { BedItem, Config, EMPTY_PICKS, MediaItem, parseEvents, Picks, Trip, type Event } from "../shared/schema";
import { closingText, yearStats } from "../shared/stats";
import { buildStoryboard, type Storyboard } from "../shared/storyboard";
import { readJson, type Workspace } from "../shared/workspace";

export type State = {
  config: Config;
  events: Event[];
  trips: Trip[];
  media: MediaItem[];
  matched: MatchResult;
  picks: Picks;
  resolved: Resolved;
  cells: GridCell[];
  closing: string;
  warnings: string[];
  /** Stills from every folder ever scanned for the bed (bed.json); `bedPool` picks the ones in use. */
  bed: BedItem[];
};

export function loadState(ws: Workspace, today: string, picksOverride?: Picks): State {
  const stated = readJson(ws, "reel.config.json", Config);
  // Without `until`, the year runs up to today (all of it once the year is over).
  const yearEnd = `${stated.year}-12-31`;
  const config: Config = { ...stated, until: stated.until ?? (today < yearEnd ? today : yearEnd) };
  const events = parseEvents(readJson(ws, "events.json", z.unknown(), []));
  const trips = readJson(ws, "trips.json", z.array(Trip), []);
  const media = readJson(ws, "media.json", z.array(MediaItem), []).filter(
    (m) => Number(nightDate(m.takenAt, config.nightEndsAt).slice(0, 4)) === config.year,
  );
  const picks = picksOverride ?? readJson(ws, "picks.json", Picks, EMPTY_PICKS);
  const matched = matchMedia([...events, ...picks.added], media, config);
  const resolved = resolvePicks(events, media, picks, matched, config);
  const cells = buildCells(config.year, resolved, trips, config, today);
  const shot = media.map((m) => ({ type: m.type, day: nightDate(m.takenAt, config.nightEndsAt) }));
  const closing = closingText(yearStats(resolved, trips, config, shot), config);
  const bed = readJson(ws, "bed.json", z.array(BedItem), []);
  return { config, events, trips, media, matched, picks, resolved, cells, closing, warnings: resolved.warnings, bed };
}

/** `turn`: clockwise degrees the owner turned it by in the picker. `aspect`: its width / height upright, before that turn. */
export type ReelMedia = {
  type: MediaItem["type"]; day: string; duration?: number; small?: string; large?: string; hq?: string; hqStart?: number; hqEnd?: number;
  thumb: string; turn?: Turn; aspect?: number;
};
/** The background video as the reel plays it: where it is, its loop's length, how strongly it shows, and whether the bed is over it. */
/** `frames`: the loop as numbered pictures (`url` + 0001.jpg ...), once made; the reel shows those instead of the video. */
export type ReelBackdrop = { url: string; duration: number; strength: number; bed: boolean; frames?: { url: string; count: number } };
/**
 * `bed`: the bed folders' stills by id, when the owner chose folders and they hold usable footage; else the default bed.
 * `backdrop`: the background video, when one is chosen and its file is there.
 */
export type ReelData = Pick<State, "config" | "cells" | "resolved" | "closing"> & {
  storyboard: Storyboard; media: Record<string, ReelMedia>; bed?: Record<string, { day?: string; thumb: string }>; bedSeed: number;
  bedReach: BedReach; backdrop?: ReelBackdrop;
};

/**
 * `hq`: full-size copies ready on disk (the opening's and dives' windows), by media id: file name and the window it covers.
 * `hasBackdrop`: whether the chosen background video's file is in the backdrops folder; `backdropFrames`: how many of its
 * frames are made as pictures, if they are.
 */
export function reelData(state: State, publicUrl: string, hq: Map<string, { name: string; start: number; end?: number }> = new Map(),
  hasBackdrop: (file: string) => boolean = () => true, backdropFrames: (file: string) => number | undefined = () => undefined): ReelData {
  const url = (id: string, variant: string) => `${publicUrl}/media/${encodeURIComponent(id)}/${variant}`;
  // Hidden footage is left out entirely: Hide removes it everywhere, the footage bed included.
  const hidden = new Set(state.picks.hidden);
  const media = Object.fromEntries(
    state.media.filter((m) => !hidden.has(m.id)).map((m) => [
      m.id,
      {
        type: m.type,
        day: nightDate(m.takenAt, state.config.nightEndsAt),
        duration: m.duration,
        small: m.files.small ? url(m.id, "small") : undefined,
        large: m.files.large ? url(m.id, "large") : undefined,
        hq: hq.has(m.id) ? url(m.id, hq.get(m.id)!.name) : undefined,
        hqStart: hq.get(m.id)?.start,
        hqEnd: hq.get(m.id)?.end,
        thumb: url(m.id, "thumb"),
        ...(m.width > 0 && m.height > 0 ? { aspect: Number((m.width / m.height).toFixed(4)) } : {}),
        ...(turnOf(state.picks, m.id) ? { turn: turnOf(state.picks, m.id) } : {}),
      },
    ]),
  );
  const pool = bedPool(state);
  const bed = pool.length
    ? Object.fromEntries(pool.map((b) => [b.id, { ...(b.day ? { day: b.day } : {}), thumb: `${publicUrl}/bed/${encodeURIComponent(b.id)}/thumb` }]))
    : undefined;
  const b = state.picks.backdrop;
  const count = b && backdropFrames(b.file);
  const backdrop = b && hasBackdrop(b.file)
    ? {
        url: `${publicUrl}/backdrop/${encodeURIComponent(b.file)}`, duration: b.duration, strength: b.strength, bed: b.bed,
        ...(count ? { frames: { url: `${publicUrl}/backdrop/${encodeURIComponent(framesDirOf(b.file))}/`, count } } : {}),
      }
    : undefined;
  const { config, cells, resolved, closing } = state;
  return {
    config, cells, resolved, closing, storyboard: buildStoryboard(resolved, cells, config), media, bed, bedSeed: state.picks.bed?.seed ?? 0,
    bedReach: state.picks.bed?.reach ?? "week",
    ...(backdrop ? { backdrop } : {}),
  };
}
