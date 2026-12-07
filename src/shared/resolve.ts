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
/** A clip shown full screen, and `date`: the square it plays in: the day whose list holds it, else the event's first day. */
export type PlacedClip = ItemRef & { eventId: string; date: string };
/** `dives`: clips the fly-over dives into on the way, each in its own square. */
export type Resolved = { events: ResolvedEvent[]; opening?: PlacedClip; dives?: PlacedClip[]; warnings: string[] };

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
    own !== undefined ? { feature: own, named: "own" }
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
      const named = own.name ? { ...event, name: own.name } : event;
      return { event: named, items, cover, ...naming(event, own.feature), reviewed: true, days, covers };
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
      // One the owner unticked stays unnamed, and its place is not given to another.
      .filter((r) => r.named !== "own")
      .forEach((r) => Object.assign(r, { feature: true, named: "auto" }));
  }

  /** Where a chosen clip plays, or why it cannot: `what` names it in the warning. */
  const place = (ref: ItemRef, what: string, otherwise: string): PlacedClip | undefined => {
    const id = ref.media;
    if (!usable(id)) {
      warnings.push(`${what} ${id} is ${hidden.has(id) ? "hidden" : "missing"}`);
      return undefined;
    }
    // The event whose square shows the clip, else the event whose nights it was filmed on.
    const night = nightDate(byId.get(id)!.takenAt, config.nightEndsAt);
    const holds = (list: ItemRef[]) => list.some((i) => i.media === id);
    const owner = resolved.find((r) => holds(r.items) || Object.values(r.days).some(holds))
      ?? resolved.find((r) => r.event.date <= night && night <= (r.event.until ?? r.event.date));
    if (!owner) {
      warnings.push(`${what} ${id} was filmed on a day without an event; ${otherwise}`);
      return undefined;
    }
    // The square that plays it: a day whose own list holds it, else the night it was filmed if that day has no list of
    // its own (that square plays what was filmed that day), else the event's first day.
    const inList = Object.keys(owner.days).sort().find((d) => holds(owner.days[d]));
    const filmed = night >= owner.event.date && night <= (owner.event.until ?? owner.event.date) && !owner.days[night] ? night : undefined;
    return { ...ref, eventId: owner.event.id, date: inList ?? filmed ?? owner.event.date };
  };

  let opening = picks.opening && place(picks.opening, "The opening clip", "the default opening is used");
  if (!opening) {
    const longest = resolved
      .filter((r) => r.feature)
      .flatMap((r) => r.items.map((i) => ({ i, r, m: byId.get(i.media)! })))
      .filter(({ m }) => m.type === "video")
      .sort((x, y) => (y.m.duration ?? 0) - (x.m.duration ?? 0))[0];
    if (longest) opening = { ...longest.i, eventId: longest.r.event.id, date: longest.r.event.date };
  }
  const dives = (picks.dives ?? []).flatMap((ref) => place(ref, "The clip to dive into", "it is left out") ?? []);
  return { events: resolved, opening, ...(dives.length ? { dives } : {}), warnings };
}
