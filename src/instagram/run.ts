/**
 * Turns an Instagram download into a reel workspace in one go: copies the year's stories, reels and posts under names
 * that carry their time, writes a config, events and trips where the workspace has none, reads the footage, and picks
 * the opening and dives from what reached the most people. Never overwrites what the person wrote or chose.
 */
import { copyFileSync, existsSync, mkdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { runIngest, type IngestOptions, type IngestReport } from "../ingest/run";
import { Config, EMPTY_PICKS, MediaItem, parseEvents, Picks, Trip } from "../shared/schema";
import { readJson, writeJsonAtomic, type Workspace } from "../shared/workspace";
import { fillPicks, igFileName, nightOf, suggestMoments, suggestTrips } from "./plan";
import { readExport } from "./read";

export type ImportOptions = {
  /** For a new workspace: the reel's year (else the latest year in the download) and home time zone (else this machine's). */
  year?: number;
  timezone?: string;
  /** Also add a story event for each night no event covers, to an events.json the person already has. */
  moments?: boolean;
  log?: (line: string) => void;
  onProgress?: IngestOptions["onProgress"];
};

export type ImportReport = {
  /** Items in the download, items of the reel's year, files copied now, events and trips written now. */
  items: number; inYear: number; copied: number; events: number; trips: number;
  opening: boolean; dives: number; ingest: IngestReport;
};

/** The folder inside the workspace the footage is copied to. */
export const FOLDER = "instagram";

const exists = (ws: Workspace, name: string) => existsSync(join(ws.root, name));
const rawJson = (ws: Workspace, name: string): any => JSON.parse(readFileSync(join(ws.root, name), "utf8"));

export async function importInstagram(download: string, ws: Workspace, opts: ImportOptions = {}): Promise<ImportReport> {
  const log = opts.log ?? (() => {});
  const items = readExport(download);
  log(`Found ${items.length} stories, reels and post items in the download.`);
  mkdirSync(ws.root, { recursive: true });
  const folder = join(ws.root, FOLDER);

  // Config: a new one, or the existing one with the footage folder added.
  if (!exists(ws, "reel.config.json")) {
    const timezone = opts.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
    const probe = Config.parse({ media: [], timezone, year: 0 });
    const year = opts.year ?? Math.max(...items.map((i) => Number(nightOf(i, probe, []).slice(0, 4))), new Date().getFullYear() - 1);
    writeJsonAtomic(ws, "reel.config.json", { media: [folder], timezone, year });
    log(`Wrote reel.config.json for ${year}, time zone ${timezone}.`);
  } else {
    const raw = rawJson(ws, "reel.config.json");
    if (!raw.media?.includes(folder)) {
      writeJsonAtomic(ws, "reel.config.json", { ...raw, media: [...(raw.media ?? []), folder] });
      log(`Added ${folder} to the config's media folders.`);
    }
  }
  const config = readJson(ws, "reel.config.json", Config);

  // Trips, only for a workspace without any: from where things were filmed. Unnamed, so they are listed to be named.
  let tripsWritten = 0;
  if (!exists(ws, "trips.json")) {
    const found = suggestTrips(items, config);
    writeJsonAtomic(ws, "trips.json", found.map((t) => t.trip));
    tripsWritten = found.length;
    for (const { trip, near } of found) {
      log(`Trip ${trip.from} to ${trip.to}, near ${near.lat.toFixed(2)}, ${near.lon.toFixed(2)}: give it a label (a country names its flag) and a timezone in trips.json.`);
    }
  }
  const trips = readJson(ws, "trips.json", z.array(Trip), []);

  // Events: every night with stories for a new workspace; added to the person's own list only when asked.
  let eventsWritten = 0;
  if (!exists(ws, "events.json")) {
    const moments = suggestMoments(items, config, trips, []);
    writeJsonAtomic(ws, "events.json", moments);
    eventsWritten = moments.length;
  } else if (opts.moments) {
    const raw = rawJson(ws, "events.json") as unknown[];
    const moments = suggestMoments(items, config, trips, parseEvents(raw));
    if (moments.length) writeJsonAtomic(ws, "events.json", [...raw, ...moments]);
    eventsWritten = moments.length;
  }
  if (eventsWritten) log(`Wrote ${eventsWritten} story nights to events.json; rename them freely.`);

  // Footage of the reel's year, named with its exact time; files already copied are left alone.
  mkdirSync(folder, { recursive: true });
  const ours = items.filter((i) => Number(nightOf(i, config, trips).slice(0, 4)) === config.year);
  let copied = 0;
  for (const item of ours) {
    const target = join(folder, igFileName(item));
    if (existsSync(target) && statSync(target).size === statSync(item.path).size) continue;
    copyFileSync(item.path, target);
    copied++;
  }
  log(`Copied ${copied} new files (${ours.length} of the download's items are from ${config.year}).`);

  const ingest = await runIngest(ws, { log, onProgress: opts.onProgress });

  // Opening and dives, where the person has not chosen them.
  const media = readJson(ws, "media.json", z.array(MediaItem), []);
  const events = parseEvents(readJson(ws, "events.json", z.unknown(), []));
  const before = readJson(ws, "picks.json", Picks, EMPTY_PICKS);
  const byName = new Map(ours.map((i) => [igFileName(i), i]));
  const picks = fillPicks(before, events, media, byName, config);
  if (JSON.stringify(picks) !== JSON.stringify(before)) writeJsonAtomic(ws, "picks.json", picks);

  return {
    items: items.length, inYear: ours.length, copied, events: eventsWritten, trips: tripsWritten,
    opening: !!picks.opening, dives: picks.dives?.length ?? 0, ingest,
  };
}
