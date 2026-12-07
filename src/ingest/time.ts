/** When a photo or video was taken, from the best source a file offers. */
import { DateTime } from "luxon";
import type { MediaItem, Trip } from "../shared/schema";

export type TimeInput = {
  exif?: { DateTimeOriginal?: string; OffsetTimeOriginal?: string };
  videoCreationTime?: string;
  fileName: string;
  fileMtime: Date;
};

type Resolved = { takenAt: string; timeSource: MediaItem["timeSource"] };

const plausible = (dt: DateTime) => dt.isValid && dt.year >= 1990 && dt.year <= 2100;

/** The zone for a moment: a trip's own zone when the home-zone date falls inside that trip, else home. */
function zoneFor(date: string, home: string, trips: Trip[]): string {
  return trips.find((t) => t.timezone && t.from <= date && date <= t.to)?.timezone ?? home;
}

/** Wall-clock parts (no offset) placed in the right zone. */
function wallClock(parts: { year: number; month: number; day: number; hour: number; minute: number; second: number }, home: string, trips: Trip[]) {
  const date = DateTime.fromObject(parts, { zone: home });
  if (!plausible(date)) return null;
  return DateTime.fromObject(parts, { zone: zoneFor(date.toISODate()!, home, trips) });
}

/** An instant shown in the right zone. */
function instant(dt: DateTime, home: string, trips: Trip[]) {
  if (!plausible(dt)) return null;
  return dt.setZone(zoneFor(dt.setZone(home).toISODate()!, home, trips));
}

const EXIF = /^(\d{4}):(\d{2}):(\d{2}) (\d{2}):(\d{2}):(\d{2})/;
const NAME = /(?:^|[^0-9])(\d{4})(\d{2})(\d{2})[_-](\d{2})(\d{2})(\d{2})/;
/** A name carrying an exact moment in UTC, such as IG_story_20260903T193000Z_123.mp4 (written by the Instagram import). */
const UTC_NAME = /(?:^|[^0-9])(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z/;

function parts(m: RegExpMatchArray) {
  const [year, month, day, hour, minute, second] = m.slice(1, 7).map(Number);
  return { year, month, day, hour, minute, second };
}

export function resolveTakenAt(input: TimeInput, timezone: string, trips: Trip[]): Resolved {
  const out = (dt: DateTime | null, timeSource: Resolved["timeSource"]) =>
    dt ? { takenAt: dt.toISO({ includeOffset: true })!, timeSource } : null;

  const exif = input.exif?.DateTimeOriginal?.match(EXIF);
  if (exif) {
    const offset = input.exif?.OffsetTimeOriginal;
    const withOffset = offset ? DateTime.fromObject(parts(exif), { zone: `UTC${offset}` }) : null;
    const found = out(withOffset ? (plausible(withOffset) ? withOffset : null) : wallClock(parts(exif), timezone, trips), "exif");
    if (found) return found;
  }
  if (input.videoCreationTime) {
    const found = out(instant(DateTime.fromISO(input.videoCreationTime, { zone: "utc" }), timezone, trips), "video-meta");
    if (found) return found;
  }
  const utc = input.fileName.match(UTC_NAME);
  if (utc) {
    const found = out(instant(DateTime.fromObject(parts(utc), { zone: "utc" }), timezone, trips), "filename");
    if (found) return found;
  }
  const name = input.fileName.match(NAME);
  if (name) {
    const found = out(wallClock(parts(name), timezone, trips), "filename");
    if (found) return found;
  }
  return out(instant(DateTime.fromJSDate(input.fileMtime), timezone, trips) ?? DateTime.fromJSDate(input.fileMtime).setZone(timezone), "file-date")!;
}

/**
 * The year a file's name says it was taken in, when that is plainly not `year`: phone names such as IMG_20170612_101500.
 * New Year's Eve and New Year's Day are left to the full read, since a night or a time zone can move them across. Lets
 * a whole library be passed over without opening files from other years.
 */
export function clearlyOtherYear(fileName: string, year: number): number | undefined {
  const m = fileName.match(NAME) ?? fileName.match(UTC_NAME);
  if (!m) return undefined;
  const { year: y, month, day } = parts(m);
  if (y === year || y < 1990 || y > 2100 || month < 1 || month > 12 || day < 1 || day > 31) return undefined;
  if ((month === 12 && day === 31) || (month === 1 && day === 1)) return undefined;
  return y;
}
