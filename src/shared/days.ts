/** What one day's square of an event plays. */
import type { ResolvedEvent } from "./resolve";
import type { ItemRef } from "./schema";

/**
 * The day's own list if it has one (even empty), else what was filmed that day, else all of the event's footage. A
 * trip's days are in different places, so there a day without footage of its own plays nothing, and its square shows
 * the trip's colour, rather than another place's footage.
 */
export function itemsForDay(r: ResolvedEvent, day: string, dayOf: (mediaId: string) => string | undefined): ItemRef[] {
  const own = r.days[day];
  if (own) return own;
  const today = r.items.filter((i) => dayOf(i.media) === day);
  return today.length || r.event.kind === "trip" ? today : r.items;
}

/**
 * The picture a day's square shows in the picker: the one chosen for that day, else the event's cover if the day plays
 * it, else the day's first photo, else whatever it plays first. A one-day event shows its cover.
 */
export function coverForDay(r: ResolvedEvent, day: string, dayOf: (mediaId: string) => string | undefined,
  isPhoto: (mediaId: string) => boolean): string | undefined {
  if (!r.event.until) return r.cover;
  if (r.covers[day]) return r.covers[day];
  const list = itemsForDay(r, day, dayOf).map((i) => i.media);
  if (r.cover && list.includes(r.cover)) return r.cover;
  return list.find(isPhoto) ?? list[0] ?? (r.event.kind === "trip" ? undefined : r.cover);
}
