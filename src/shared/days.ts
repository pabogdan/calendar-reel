/** What one day's square of an event plays. */
import type { ResolvedEvent } from "./resolve";
import type { ItemRef } from "./schema";

/** The day's own list if it has one (even empty), else what was filmed that day, else all of the event's footage. */
export function itemsForDay(r: ResolvedEvent, day: string, dayOf: (mediaId: string) => string | undefined): ItemRef[] {
  const own = r.days[day];
  if (own) return own;
  const today = r.items.filter((i) => dayOf(i.media) === day);
  return today.length ? today : r.items;
}
