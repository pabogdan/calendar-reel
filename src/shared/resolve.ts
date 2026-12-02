/** What the reel will actually show: the person's picks where they made them, suggestions everywhere else. */
import { nightDate } from "./dates";
import type { MatchResult } from "./match";
import type { Config, Event, ItemRef, MediaItem, Picks } from "./schema";

/** `days`: a multi-day event's own lists per day, usable media only, only for dates inside the event. */
/** `named`: why `feature` is what it is: the event's own tick, the kinds chosen for names, the automatic choice, or none. */
export type ResolvedEvent = {
  event: Event; items: ItemRef[]; cover?: string; feature: boolean; reviewed: boolean; days: Record<string, ItemRef[]>;
  named: "own" | "kind" | "auto" | "no";
  /** A multi-day event's chosen picture per day, usable media only. */
  covers: Record<string, string>;
};
/** `date`: the square the opening plays in: the day whose list holds the clip, else the event's first day. */
export type Resolved = { events: ResolvedEvent[]; opening?: ItemRef & { eventId: string; date: string }; warnings: string[] };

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

  const kinds = picks.names?.kinds;
  const naming = (event: Event, own: boolean | undefined): Pick<ResolvedEvent, "feature" | "named"> =>
    own !== undefined && (kinds || own) ? { feature: own, named: "own" }
      : kinds ? { feature: kinds === "all" || kinds.includes(event.kind), named: kinds === "all" || kinds.includes(event.kind) ? "kind" : "no" }
      : { feature: false, named: "no" };

  const resolved: ResolvedEvent[] = all.map((event) => {
    const own = picks.events[event.id];
    if (own) {
      const keep = (list: ItemRef[]) => list.filter((i) => {
        if (usable(i.media)) return true;
        warnings.push(`${event.name}: ${hidden.has(i.media) ? "hidden" : "missing"} media ${i.media} left out`);
        return false;
      });
      const items = keep(own.items);
      const days: Record<string, ItemRef[]> = {};
      for (const [day, list] of Object.entries(own.days ?? {})) {
        if (day >= event.date && day <= (event.until ?? event.date)) days[day] = keep(list);
        else warnings.push(`${event.name}: footage chosen for ${day}, which is not one of its days, left out`);
      }
      const cover = own.cover && usable(own.cover) ? own.cover : items[0]?.media;
      const covers = Object.fromEntries(Object.entries(own.covers ?? {})
        .filter(([day, id]) => usable(id) && day >= event.date && day <= (event.until ?? event.date)));
      return { event, items, cover, ...naming(event, own.feature), reviewed: true, days, covers };
    }
    const items = (matched.byEvent[event.id] ?? []).filter(usable).map((media) => ({ media }));
    const cover = items.find((i) => byId.get(i.media)?.type === "photo")?.media ?? items[0]?.media;
    return { event, items, cover, ...naming(event, undefined), reviewed: false, days: {}, covers: {} };
  });

  if (!kinds && !resolved.some((r) => r.feature)) {
    [...resolved]
      .filter((r) => r.items.length)
      .sort((x, y) => y.items.length - x.items.length || x.event.date.localeCompare(y.event.date))
      .slice(0, AUTO_FEATURES)
      .forEach((r) => Object.assign(r, { feature: true, named: "auto" }));
  }

  let opening: Resolved["opening"];
  if (picks.opening) {
    const id = picks.opening.media;
    if (usable(id)) {
      // The event whose square shows the clip, else the event whose nights it was filmed on.
      const night = nightDate(byId.get(id)!.takenAt, config.nightEndsAt);
      const holds = (list: ItemRef[]) => list.some((i) => i.media === id);
      const owner = resolved.find((r) => holds(r.items) || Object.values(r.days).some(holds))
        ?? resolved.find((r) => r.event.date <= night && night <= (r.event.until ?? r.event.date));
      // The square that plays it: a day whose own list holds it, else the night it was filmed if that day has no list of
      // its own (that square plays what was filmed that day), else the event's first day.
      const inList = owner && Object.keys(owner.days).sort().find((d) => holds(owner.days[d]));
      const filmed = owner && night >= owner.event.date && night <= (owner.event.until ?? owner.event.date) && !owner.days[night] ? night : undefined;
      if (owner) opening = { ...picks.opening, eventId: owner.event.id, date: inList ?? filmed ?? owner.event.date };
      else warnings.push(`The opening clip ${id} was filmed on a day without an event; the default opening is used`);
    } else warnings.push(`The opening clip ${id} is ${hidden.has(id) ? "hidden" : "missing"}`);
  }
  if (!opening) {
    const longest = resolved
      .filter((r) => r.feature)
      .flatMap((r) => r.items.map((i) => ({ i, r, m: byId.get(i.media)! })))
      .filter(({ m }) => m.type === "video")
      .sort((x, y) => (y.m.duration ?? 0) - (x.m.duration ?? 0))[0];
    if (longest) opening = { ...longest.i, eventId: longest.r.event.id, date: longest.r.event.date };
  }
  return { events: resolved, opening, warnings };
}
