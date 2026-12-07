/** Schemas for every data file in a workspace. Unknown keys are stripped, so money fields never survive an import. */
import { z } from "zod";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "expected a date as YYYY-MM-DD");

export const DEFAULT_KINDS: Record<string, string> = {
  concert: "#3987e5",
  festival: "#d95926",
  comedy: "#199e70",
  other: "#c98500",
  /** A trip made into an event in the picker, so its days show their footage. */
  trip: "#8a63d2",
  /** A night with Instagram stories that no event covered, made by the Instagram import. */
  story: "#d6457a",
};

export const Config = z.object({
  media: z.array(z.string()),
  timezone: z.string(),
  nightEndsAt: z.number().int().min(0).max(23).default(6),
  kinds: z.record(z.string()).default(DEFAULT_KINDS).transform((k) => ({ ...DEFAULT_KINDS, ...k })),
  year: z.number().int(),
  until: isoDate.optional(),
  title: z.string().optional(),
  closing: z.string().optional(),
  tempo: z.object({ bpm: z.number().positive(), offset: z.number().min(0).default(0) }).optional(),
  maxSeconds: z.number().positive().default(35),
  captions: z.boolean().default(true),
  /** The opening's and dives' own sound in the reel (the squares are always silent). */
  sound: z.boolean().default(true),
  /** Renders draw on the graphics card (about twice as fast); false draws on the processor. */
  gpu: z.boolean().default(true),
  output: z
    .object({ width: z.number().int(), height: z.number().int(), fps: z.number().int() })
    .default({ width: 1080, height: 1920, fps: 30 }),
});
export type Config = z.infer<typeof Config>;

export const Event = z.object({
  id: z.string(),
  date: isoDate,
  until: isoDate.optional(),
  name: z.string().min(1),
  kind: z.string().default("other"),
  venue: z.string().optional(),
  city: z.string().optional(),
});
export type Event = z.infer<typeof Event>;

const EventInput = Event.extend({ id: z.string().optional() });

export function slug(text: string): string {
  return text
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function eventId(e: { date: string; name: string }): string {
  return `${e.date}-${slug(e.name)}`;
}

/** Events from any JSON value; fills missing ids and drops unknown fields. */
export function parseEvents(raw: unknown): Event[] {
  return z.array(EventInput).parse(raw).map((e) => ({ ...e, id: e.id ?? eventId(e) }));
}

export const Trip = z.object({
  from: isoDate,
  to: isoDate,
  label: z.string().optional(),
  kind: z.enum(["work", "fun", "other"]).default("other"),
  timezone: z.string().optional(),
});
export type Trip = z.infer<typeof Trip>;

export const MediaItem = z.object({
  id: z.string(),
  path: z.string(),
  folder: z.string(),
  type: z.enum(["photo", "video"]),
  takenAt: z.string(),
  /** "assigned": pasted or dropped onto a square without a real time of its own; it belongs to that square's day. */
  timeSource: z.enum(["exif", "video-meta", "filename", "file-date", "assigned"]),
  width: z.number(),
  height: z.number(),
  rotation: z.union([z.literal(0), z.literal(90), z.literal(180), z.literal(270)]),
  duration: z.number().optional(),
  /** HDR video: its copies are tone-mapped to normal colour. */
  hdr: z.boolean().optional(),
  /** A video's codec (h264, hevc, ...): an H.264 clip that is not HDR plays in the picker as it is, without a copy. */
  codec: z.string().optional(),
  /** The times the file itself carries, kept so capture times can be worked out again when zones or trips change. */
  raw: z
    .object({
      exif: z.object({ DateTimeOriginal: z.string().optional(), OffsetTimeOriginal: z.string().optional() }).optional(),
      videoCreationTime: z.string().optional(),
      mtime: z.string(),
    })
    .optional(),
  files: z.object({
    large: z.string().optional(),
    small: z.string().optional(),
    thumb: z.string(),
    posters: z.array(z.string()),
  }),
});
export type MediaItem = z.infer<typeof MediaItem>;

export const ItemRef = z.object({
  media: z.string(),
  in: z.number().min(0).optional(),
  out: z.number().min(0).optional(),
});
export type ItemRef = z.infer<typeof ItemRef>;

export const EventPicks = z.object({
  items: z.array(ItemRef),
  cover: z.string().optional(),
  feature: z.boolean().optional(),
  /** The name the owner gave it in the picker, in place of its name in events.json (which is never rewritten). */
  name: z.string().min(1).optional(),
  /** A multi-day event's own list per day (YYYY-MM-DD). A day without one plays what was filmed that day. */
  days: z.record(isoDate, z.array(ItemRef)).optional(),
  /** A multi-day event's picture per day in the picker's grid (YYYY-MM-DD to media id). */
  covers: z.record(isoDate, z.string()).optional(),
});
export type EventPicks = z.infer<typeof EventPicks>;

/** The built-in background patterns (see src/backdrop/pattern.ts). */
export const BACKDROP_STYLES = ["swirl", "hilbert"] as const;
export const BackdropSource = z.union([
  z.object({ style: z.enum(BACKDROP_STYLES), seed: z.number().int().min(0) }),
  z.object({ clip: z.string().min(1) }),
]);
export type BackdropSource = z.infer<typeof BackdropSource>;

/**
 * A video playing behind the whole reel, looped: a file in the workspace's backdrops folder, made from a built-in pattern
 * or the owner's clip (`from`). `strength`: how much of it shows over the dark background. `bed`: the footage bed's
 * stills are still laid over it; off, the video takes their place.
 */
export const Backdrop = z.object({
  file: z.string().regex(/^[\w.-]+\.mp4$/, "a file name in the backdrops folder"),
  duration: z.number().positive(),
  from: BackdropSource,
  strength: z.number().min(0).max(1).default(0.45),
  bed: z.boolean().default(false),
});
export type Backdrop = z.infer<typeof Backdrop>;

export const Picks = z.object({
  opening: ItemRef.optional(),
  /** Clips the fly-over dives into on the way: the camera goes down into the clip's square, plays it full screen, and flies on. */
  dives: z.array(ItemRef).optional(),
  events: z.record(EventPicks).default({}),
  hidden: z.array(z.string()).default([]),
  added: z.array(Event).default([]),
  /** Which kinds of event are named in the fly-over; an event's own `feature` still wins. Unset: one by one, as before. */
  names: z.object({ kinds: z.union([z.literal("all"), z.array(z.string())]) }).optional(),
  /**
   * Folders the footage bed draws from (this year's footage only), the shuffle's seed, and how far from its own week a
   * week's stills may come: `week` nearest first, `season` six weeks either side, `year` any time.
   */
  bed: z.object({
    folders: z.array(z.string()).default([]),
    seed: z.number().int().default(0),
    reach: z.enum(["week", "season", "year"]).default("week"),
  }).optional(),
  backdrop: Backdrop.optional(),
  /** Footage stored the wrong way round, by media id: clockwise degrees to turn it, wherever it is shown. */
  rotations: z.record(z.union([z.literal(90), z.literal(180), z.literal(270)])).optional(),
});
export type Picks = z.infer<typeof Picks>;

/** A still for the footage bed, from one of the bed folders (bed.json). `day` is absent when only the file's date is known. */
export const BedItem = z.object({
  id: z.string(),
  path: z.string(),
  folder: z.string(),
  type: z.enum(["photo", "video"]),
  day: isoDate.optional(),
  thumb: z.string(),
});
export type BedItem = z.infer<typeof BedItem>;

export const EMPTY_PICKS: Picks = { events: {}, hidden: [], added: [] };
