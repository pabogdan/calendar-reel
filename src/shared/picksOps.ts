/** The edits the picker makes. Each returns new picks and leaves its input untouched. */
import type { ResolvedEvent } from "./resolve";
import type { Event, EventPicks, ItemRef, Picks } from "./schema";

const withEvent = (picks: Picks, id: string, value: EventPicks): Picks => ({ ...picks, events: { ...picks.events, [id]: value } });

/** Makes an event reviewed: a suggested event's items and cover become its picks. */
export function review(picks: Picks, r: ResolvedEvent): Picks {
  if (picks.events[r.event.id]) return picks;
  return withEvent(picks, r.event.id, { items: r.items.map((i) => ({ ...i })), ...(r.cover ? { cover: r.cover } : {}) });
}

function edit(picks: Picks, id: string, change: (e: EventPicks) => EventPicks): Picks {
  const current = picks.events[id];
  if (!current) throw new Error(`Event ${id} has not been reviewed yet; call review() first`);
  return withEvent(picks, id, change(current));
}

export function toggleItem(picks: Picks, r: ResolvedEvent, mediaId: string): Picks {
  return edit(review(picks, r), r.event.id, (e) => ({
    ...e,
    items: e.items.some((i) => i.media === mediaId) ? e.items.filter((i) => i.media !== mediaId) : [...e.items, { media: mediaId }],
  }));
}

export function moveItem(picks: Picks, eventId: string, from: number, to: number): Picks {
  return edit(picks, eventId, (e) => {
    const items = [...e.items];
    const [moved] = items.splice(from, 1);
    items.splice(to, 0, moved);
    return { ...e, items };
  });
}

const MIN_LENGTH = 0.5;

export function setTrim(picks: Picks, eventId: string, mediaId: string, inS: number, outS: number, duration: number): Picks {
  const out = Math.min(Math.max(outS, MIN_LENGTH), duration);
  const start = Math.max(0, Math.min(inS, out - MIN_LENGTH));
  return edit(picks, eventId, (e) => ({
    ...e,
    items: e.items.map((i): ItemRef => (i.media === mediaId ? { media: mediaId, in: Number(start.toFixed(2)), out: Number(out.toFixed(2)) } : i)),
  }));
}

export function setCover(picks: Picks, r: ResolvedEvent, mediaId: string): Picks {
  return edit(review(picks, r), r.event.id, (e) => ({ ...e, cover: mediaId }));
}

export function setFeature(picks: Picks, r: ResolvedEvent, on: boolean): Picks {
  return edit(review(picks, r), r.event.id, (e) => ({ ...e, feature: on }));
}

export function setOpening(picks: Picks, ref: ItemRef | undefined): Picks {
  const { opening: _, ...rest } = picks;
  return ref ? { ...rest, opening: ref } : rest;
}

export function hideMedia(picks: Picks, mediaId: string): Picks {
  const events = Object.fromEntries(
    Object.entries(picks.events).map(([id, e]) => [
      id,
      { ...e, items: e.items.filter((i) => i.media !== mediaId), ...(e.cover === mediaId ? { cover: undefined } : {}) },
    ]),
  );
  const next = { ...picks, events, hidden: picks.hidden.includes(mediaId) ? picks.hidden : [...picks.hidden, mediaId] };
  return picks.opening?.media === mediaId ? setOpening(next, undefined) : next;
}

export function unhideMedia(picks: Picks, mediaId: string): Picks {
  return { ...picks, hidden: picks.hidden.filter((h) => h !== mediaId) };
}

export function addEvent(picks: Picks, event: Event): Picks {
  return picks.added.some((e) => e.id === event.id) ? picks : { ...picks, added: [...picks.added, event] };
}
