/** Footage offered for an event in the picker: everything from its nights, optionally a week either side; or one chosen night. */
import { addDays, nightDate } from "../shared/dates";
import type { Event, MediaItem } from "../shared/schema";

/** How many days either side "around" reaches. */
export const AROUND = 7;

const dayNumber = (date: string) => Date.parse(`${date}T00:00:00Z`) / 86_400_000;

/** Footage from the nights within a week either side of `day`, nearest night first, then in time order. */
export function nearby(day: string, media: MediaItem[], nightEndsAt: number): MediaItem[] {
  const away = (m: MediaItem) => Math.abs(dayNumber(nightDate(m.takenAt, nightEndsAt)) - dayNumber(day));
  return media
    .filter((m) => away(m) <= AROUND)
    .sort((a, b) => away(a) - away(b) || Date.parse(a.takenAt) - Date.parse(b.takenAt));
}

export function candidatesFor(event: Event, media: MediaItem[], nightEndsAt: number, widen: boolean, day?: string): MediaItem[] {
  const first = day ?? (widen ? addDays(event.date, -AROUND) : event.date);
  const last = day ?? (widen ? addDays(event.until ?? event.date, AROUND) : event.until ?? event.date);
  return media
    .filter((m) => {
      const night = nightDate(m.takenAt, nightEndsAt);
      return first <= night && night <= last;
    })
    .sort((a, b) => Date.parse(a.takenAt) - Date.parse(b.takenAt));
}
