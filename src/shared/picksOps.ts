/** The edits the picker makes. Each returns new picks and leaves its input untouched. */
import type { ResolvedEvent } from "./resolve";
import { eventId, type BackdropSource, type Event, type EventPicks, type ItemRef, type Picks, type Trip } from "./schema";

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

/** One day of a multi-day event, with what its square plays now: the first edit to that day starts from `plays`. */
export type DayRef = { day: string; plays: ItemRef[] };

/** Changes the event's main list, or with `at` that day's own list. */
function editList(picks: Picks, id: string, at: DayRef | undefined, change: (items: ItemRef[]) => ItemRef[]): Picks {
  if (!at) return edit(picks, id, (e) => ({ ...e, items: change(e.items) }));
  return edit(picks, id, (e) => {
    const list = e.days?.[at.day] ?? at.plays.map((i) => ({ ...i }));
    return { ...e, days: { ...e.days, [at.day]: change(list) } };
  });
}

export function toggleItem(picks: Picks, r: ResolvedEvent, mediaId: string, at?: DayRef): Picks {
  return editList(review(picks, r), r.event.id, at, (items) =>
    items.some((i) => i.media === mediaId) ? items.filter((i) => i.media !== mediaId) : [...items, { media: mediaId }]);
}

/**
 * Replaces the whole list at once (with `at`, that day's): for adding or removing many clips in one go, and for undoing
 * that. Trims are kept as given.
 */
export function setItems(picks: Picks, r: ResolvedEvent, items: ItemRef[], at?: DayRef): Picks {
  return editList(review(picks, r), r.event.id, at, () => items.map((i) => ({ ...i })));
}

/** Adds a clip at the end unless it is already there. */
export function addItem(picks: Picks, r: ResolvedEvent, mediaId: string, at?: DayRef): Picks {
  return editList(review(picks, r), r.event.id, at, (items) => (items.some((i) => i.media === mediaId) ? items : [...items, { media: mediaId }]));
}

export function moveItem(picks: Picks, eventId: string, from: number, to: number, at?: DayRef): Picks {
  return editList(picks, eventId, at, (list) => {
    const items = [...list];
    const [moved] = items.splice(from, 1);
    items.splice(to, 0, moved);
    return items;
  });
}

const MIN_LENGTH = 0.5;

export function setTrim(picks: Picks, eventId: string, mediaId: string, inS: number, outS: number, duration: number, at?: DayRef): Picks {
  const out = Math.min(Math.max(outS, MIN_LENGTH), duration);
  const start = Math.max(0, Math.min(inS, out - MIN_LENGTH));
  return editList(picks, eventId, at, (items) =>
    items.map((i): ItemRef => (i.media === mediaId ? { media: mediaId, in: Number(start.toFixed(2)), out: Number(out.toFixed(2)) } : i)));
}

/** With `day`, the picture for that day of a multi-day event; without, the event's cover. */
export function setCover(picks: Picks, r: ResolvedEvent, mediaId: string, day?: string): Picks {
  return edit(review(picks, r), r.event.id, (e) => (day ? { ...e, covers: { ...e.covers, [day]: mediaId } } : { ...e, cover: mediaId }));
}

export function setFeature(picks: Picks, r: ResolvedEvent, on: boolean): Picks {
  return edit(review(picks, r), r.event.id, (e) => ({ ...e, feature: on }));
}

/** Names the event in the picker and the reel; an empty name, or its name in events.json (`original`), takes the new one away. */
export function rename(picks: Picks, r: ResolvedEvent, name: string, original: string): Picks {
  const chosen = name.trim();
  return edit(review(picks, r), r.event.id, ({ name: _, ...rest }) => (chosen && chosen !== original ? { ...rest, name: chosen } : rest));
}

/** The event follows the kinds chosen for names again. */
export function followNames(picks: Picks, r: ResolvedEvent): Picks {
  const current = picks.events[r.event.id];
  if (!current || current.feature === undefined) return picks;
  const { feature: _, ...rest } = current;
  return withEvent(picks, r.event.id, rest);
}

export function setNames(picks: Picks, names: Picks["names"] | undefined): Picks {
  const { names: _, ...rest } = picks;
  return names ? { ...rest, names } : rest;
}

export function setBed(picks: Picks, bed: Picks["bed"] | undefined): Picks {
  const { bed: _, ...rest } = picks;
  return bed && (bed.folders.length || bed.seed || bed.reach !== "week") ? { ...rest, bed } : rest;
}

/** Names for one more or one fewer kind, starting from what the picks hold now (`present`: the kinds in the year). */
export function toggleNameKind(picks: Picks, kind: string, present: string[]): Picks {
  const kinds = picks.names?.kinds;
  const current = kinds === "all" ? present : kinds ?? [];
  return setNames(picks, { kinds: current.includes(kind) ? current.filter((k) => k !== kind) : [...current, kind] });
}

const bedOf = (picks: Picks): NonNullable<Picks["bed"]> => picks.bed ?? { folders: [], seed: 0, reach: "week" };

export function addBedFolder(picks: Picks, folder: string): Picks {
  const bed = bedOf(picks);
  return bed.folders.includes(folder) ? picks : setBed(picks, { ...bed, folders: [...bed.folders, folder] });
}

export function removeBedFolder(picks: Picks, folder: string): Picks {
  const bed = bedOf(picks);
  return setBed(picks, { ...bed, folders: bed.folders.filter((f) => f !== folder) });
}

export function shuffleBed(picks: Picks, seed: number): Picks {
  return setBed(picks, { ...bedOf(picks), seed });
}

/** How far from its own week each week's stills may come. */
export function setBedReach(picks: Picks, reach: NonNullable<Picks["bed"]>["reach"]): Picks {
  return setBed(picks, { ...bedOf(picks), reach });
}

export function setOpening(picks: Picks, ref: ItemRef | undefined): Picks {
  const { opening: _, ...rest } = picks;
  return ref ? { ...rest, opening: ref } : rest;
}

export function hideMedia(picks: Picks, mediaId: string): Picks {
  const events = Object.fromEntries(
    Object.entries(picks.events).map(([id, e]) => [
      id,
      {
        ...e,
        items: e.items.filter((i) => i.media !== mediaId),
        ...(e.days ? { days: Object.fromEntries(Object.entries(e.days).map(([d, list]) => [d, list.filter((i) => i.media !== mediaId)])) } : {}),
        ...(e.cover === mediaId ? { cover: undefined } : {}),
        ...(e.covers ? { covers: Object.fromEntries(Object.entries(e.covers).filter(([, id]) => id !== mediaId)) } : {}),
      },
    ]),
  );
  const next = { ...picks, events, hidden: picks.hidden.includes(mediaId) ? picks.hidden : [...picks.hidden, mediaId] };
  const shown = picks.opening?.media === mediaId ? setOpening(next, undefined) : next;
  return picks.dives?.some((d) => d.media === mediaId) ? toggleDive(shown, { media: mediaId }) : shown;
}

/** Dives into the clip on the way, with its trim; when it is already dived into, stops doing so. */
export function toggleDive(picks: Picks, ref: ItemRef): Picks {
  const { dives = [], ...rest } = picks;
  const next = dives.some((d) => d.media === ref.media) ? dives.filter((d) => d.media !== ref.media) : [...dives, ref];
  return next.length ? { ...rest, dives: next } : rest;
}

/** Keeps a dive's trim the same as its clip's in the square. */
export function setDiveTrim(picks: Picks, mediaId: string, inS: number, outS: number): Picks {
  if (!picks.dives?.some((d) => d.media === mediaId)) return picks;
  return { ...picks, dives: picks.dives.map((d) => (d.media === mediaId ? { media: mediaId, in: inS, out: outS } : d)) };
}

export function unhideMedia(picks: Picks, mediaId: string): Picks {
  return { ...picks, hidden: picks.hidden.filter((h) => h !== mediaId) };
}

export function addEvent(picks: Picks, event: Event): Picks {
  return picks.added.some((e) => e.id === event.id) ? picks : { ...picks, added: [...picks.added, event] };
}

/** Takes away an event made in the picker (one of `added`), with its picks. Events from events.json stay. */
export function removeEvent(picks: Picks, id: string): Picks {
  if (!picks.added.some((e) => e.id === id)) return picks;
  const { [id]: _, ...events } = picks.events;
  return { ...picks, added: picks.added.filter((e) => e.id !== id), events };
}

/** A trip as one event over its days in the reel's year, so each day shows what was filmed then. Add it with addEvent. */
export function tripEvent(trip: Trip, year: number): Event {
  const date = trip.from < `${year}-01-01` ? `${year}-01-01` : trip.from;
  const until = trip.to > `${year}-12-31` ? `${year}-12-31` : trip.to;
  const name = trip.label ?? "Trip";
  return { id: eventId({ date, name }), date, ...(until > date ? { until } : {}), name, kind: "trip" };
}

/** Plays a background video just made: a new one keeps the strength and the stills setting the last one had. */
export function chooseBackdrop(picks: Picks, made: { file: string; duration: number }, from: BackdropSource): Picks {
  const { strength = 0.45, bed = false } = picks.backdrop ?? {};
  return { ...picks, backdrop: { file: made.file, duration: made.duration, from, strength, bed } };
}

/** Changes how strongly the background video shows, or whether the footage bed's stills are laid over it. */
export function setBackdropLook(picks: Picks, look: { strength?: number; bed?: boolean }): Picks {
  return picks.backdrop ? { ...picks, backdrop: { ...picks.backdrop, ...look } } : picks;
}

/** Back to the plain dark background. The video file stays in the backdrops folder, so choosing it again is instant. */
export function removeBackdrop(picks: Picks): Picks {
  const { backdrop: _, ...rest } = picks;
  return rest;
}

/** Turns a photo or clip a quarter turn clockwise (`by` 90) or anticlockwise (-90), everywhere it is shown. */
export function rotateMedia(picks: Picks, mediaId: string, by: 90 | -90): Picks {
  const { [mediaId]: current = 0, ...others } = picks.rotations ?? {};
  const turn = (((current + by) % 360) + 360) % 360;
  const rotations = turn ? { ...others, [mediaId]: turn as 90 | 180 | 270 } : others;
  const { rotations: _, ...rest } = picks;
  return Object.keys(rotations).length ? { ...rest, rotations } : rest;
}
