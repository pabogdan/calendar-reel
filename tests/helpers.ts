/** Small builders for invented test data. */
import { Config, type Event, type MediaItem } from "../src/shared/schema";

export const config = (over: Partial<Config> = {}): Config =>
  Config.parse({ media: [], timezone: "Europe/Amsterdam", year: 2026, ...over });

export const ev = (date: string, name: string, over: Partial<Event> = {}): Event => ({
  id: `${date}-${name.toLowerCase().replace(/\W+/g, "-")}`,
  date,
  name,
  kind: "concert",
  ...over,
});

let n = 0;
export const media = (takenAt: string, over: Partial<MediaItem> = {}): MediaItem => ({
  id: `m${++n}`,
  path: `/media/${n}.jpg`,
  folder: "Album",
  type: "photo",
  takenAt,
  timeSource: "exif",
  width: 4000,
  height: 3000,
  rotation: 0,
  files: { thumb: `${n}/thumb.jpg`, posters: [] },
  ...over,
});
