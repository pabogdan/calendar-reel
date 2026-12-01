/** What the reel will actually show: the person's picks where they made them, suggestions everywhere else. */
import { nightDate } from "./dates";
import type { MatchResult } from "./match";
import type { Config, Event, ItemRef, MediaItem, Picks } from "./schema";

export type ResolvedEvent = { event: Event; items: ItemRef[]; cover?: string; feature: boolean; reviewed: boolean };
export type Resolved = { events: ResolvedEvent[]; opening?: ItemRef & { eventId: string }; warnings: string[] };

const AUTO_FEATURES = 8;

export function resolvePicks(events: Event[], media: MediaItem[], picks: Picks, matched: MatchResult, config: Config): Resolved {
  const warnings: string[] = [];
  const byId = new Map(media.map((m) => [m.id, m]));
  const hidden = new Set(picks.hidden);
  const usable = (id: string) => byId.has(id) && !hidden.has(id);
  const last = config.until ?? `${config.year}-12-31`;

  const all = [...events, ...picks.added]
    .filter((e) => Number(e.date.slice(0, 4)) === config.year && e.date <= last)
    .sort((x, y) => x.date.localeCompare(y.date));
  const known = new Set(all.map((e) => e.id));
  for (const id of Object.keys(picks.events)) if (!known.has(id)) warnings.push(`Picks name an event that is not in this year's list: ${id}`);

  const resolved: ResolvedEvent[] = all.map((event) => {
    const own = picks.events[event.id];
    if (own) {
      const items = own.items.filter((i) => {
        if (usable(i.media)) return true;
        warnings.push(`${event.name}: ${hidden.has(i.media) ? "hidden" : "missing"} media ${i.media} left out`);
        return false;
      });
      const cover = own.cover && usable(own.cover) ? own.cover : items[0]?.media;
      return { event, items, cover, feature: !!own.feature, reviewed: true };
    }
    const items = (matched.byEvent[event.id] ?? []).filter(usable).map((media) => ({ media }));
    const cover = items.find((i) => byId.get(i.media)?.type === "photo")?.media ?? items[0]?.media;
    return { event, items, cover, feature: false, reviewed: false };
  });

  if (!resolved.some((r) => r.feature)) {
    [...resolved]
      .filter((r) => r.items.length)
      .sort((x, y) => y.items.length - x.items.length || x.event.date.localeCompare(y.event.date))
      .slice(0, AUTO_FEATURES)
      .forEach((r) => (r.feature = true));
  }

  let opening: Resolved["opening"];
  if (picks.opening) {
    const id = picks.opening.media;
    if (usable(id)) {
      // The event whose square shows the clip, else the event whose nights it was filmed on.
      const night = nightDate(byId.get(id)!.takenAt, config.nightEndsAt);
      const owner = resolved.find((r) => r.items.some((i) => i.media === id))
        ?? resolved.find((r) => r.event.date <= night && night <= (r.event.until ?? r.event.date));
      if (owner) opening = { ...picks.opening, eventId: owner.event.id };
      else warnings.push(`The opening clip ${id} was filmed on a day without an event; the default opening is used`);
    } else warnings.push(`The opening clip ${id} is ${hidden.has(id) ? "hidden" : "missing"}`);
  }
  if (!opening) {
    const longest = resolved
      .filter((r) => r.feature)
      .flatMap((r) => r.items.map((i) => ({ i, r, m: byId.get(i.media)! })))
      .filter(({ m }) => m.type === "video")
      .sort((x, y) => (y.m.duration ?? 0) - (x.m.duration ?? 0))[0];
    if (longest) opening = { ...longest.i, eventId: longest.r.event.id };
  }
  return { events: resolved, opening, warnings };
}
