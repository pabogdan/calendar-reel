/** Footage offered for an event in the picker: everything from its nights, optionally a day either side; or one chosen night. */
import { addDays, nightDate } from "../shared/dates";
import type { Event, MediaItem } from "../shared/schema";

export function candidatesFor(event: Event, media: MediaItem[], nightEndsAt: number, widen: boolean, day?: string): MediaItem[] {
  const first = day ?? (widen ? addDays(event.date, -1) : event.date);
  const last = day ?? (widen ? addDays(event.until ?? event.date, 1) : event.until ?? event.date);
  return media
    .filter((m) => {
      const night = nightDate(m.takenAt, nightEndsAt);
      return first <= night && night <= last;
    })
    .sort((a, b) => Date.parse(a.takenAt) - Date.parse(b.takenAt));
}
