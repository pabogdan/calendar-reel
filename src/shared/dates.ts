/** Plain calendar dates as YYYY-MM-DD strings. No time zones: a timestamp's own offset decides its local date. */

const DAY = 86_400_000;

function toUtc(date: string): number {
  const [y, m, d] = date.split("-").map(Number);
  return Date.UTC(y, m - 1, d);
}

function fromUtc(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

/** The local date of an ISO timestamp, read from its own text (its offset is already applied). */
export function localDate(iso: string): string {
  return iso.slice(0, 10);
}

/** The day a moment belongs to when nights end at `nightEndsAt` o'clock: 00:30 counts as the night before. */
export function nightDate(iso: string, nightEndsAt: number): string {
  const hour = Number(iso.slice(11, 13));
  return hour < nightEndsAt ? addDays(localDate(iso), -1) : localDate(iso);
}

export function addDays(date: string, n: number): string {
  return fromUtc(toUtc(date) + n * DAY);
}

/** Every date from `from` to `to`, both included. */
export function eachDay(from: string, to: string): string[] {
  const out: string[] = [];
  for (let ms = toUtc(from); ms <= toUtc(to); ms += DAY) out.push(fromUtc(ms));
  return out;
}

/** Day of the year, 1 for 1 January. */
export function dayOfYear(date: string): number {
  return Math.round((toUtc(date) - Date.UTC(Number(date.slice(0, 4)), 0, 1)) / DAY) + 1;
}

/** Weekday with Monday as 0 and Sunday as 6. */
export function weekday(date: string): number {
  return (new Date(toUtc(date)).getUTCDay() + 6) % 7;
}
