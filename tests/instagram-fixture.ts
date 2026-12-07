/** Builds a small invented Instagram data download (JSON format) on disk, laid out the way Instagram lays it out. */
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

export type FakeItem = {
  /** Path inside the download, e.g. media/stories/202609/111.mp4 */
  uri: string;
  /** Unix seconds. */
  at: number;
  title?: string;
  gps?: { lat: number; lon: number };
  reach?: number;
};

export type FakeExport = { stories?: FakeItem[]; reels?: FakeItem[]; posts?: { title?: string; at: number; media: FakeItem[] }[] };

/** Instagram writes text as UTF-8 bytes read back as Latin-1; this does the same so the reader has to undo it. */
export const mangle = (s: string) => Buffer.from(s, "utf8").toString("latin1");

const at = (s: string) => Math.floor(Date.parse(s) / 1000);
export const ts = at;

function meta(item: FakeItem) {
  const exif = item.gps ? [{ latitude: item.gps.lat, longitude: item.gps.lon }, { device_id: "android-x" }] : [{ device_id: "android-x" }];
  return item.uri.endsWith(".mp4") ? { video_metadata: { exif_data: exif } } : { photo_metadata: { exif_data: exif } };
}

function media(item: FakeItem) {
  return { uri: item.uri, creation_timestamp: item.at, media_metadata: meta(item), title: mangle(item.title ?? ""), cross_post_source: { source_app: "FB" } };
}

function insight(item: FakeItem) {
  return {
    title: "",
    media_map_data: { "Media thumbnail": media(item) },
    string_map_data: {
      "Creation timestamp": { href: "", value: "", timestamp: item.at },
      "Accounts reached": { href: "", value: String(item.reach), timestamp: 0 },
    },
  };
}

const write = (file: string, value: unknown) => {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, typeof value === "string" ? value : JSON.stringify(value));
};

/**
 * Writes the download's JSON under `root` (as `<root>/instagram-someone-2026-12-01-abc/` when `nested`), and an empty
 * placeholder for every media file unless `files` makes them.
 */
export function writeExport(root: string, data: FakeExport, opts: { nested?: boolean; files?: (path: string, item: FakeItem) => void } = {}): string {
  const base = opts.nested ? join(root, "instagram-someone-2026-12-01-abc") : root;
  const act = join(base, "your_instagram_activity", "media");
  const stories = data.stories ?? [];
  const reels = data.reels ?? [];
  const posts = data.posts ?? [];
  write(join(act, "stories.json"), { ig_stories: stories.map(media) });
  write(join(act, "reels.json"), { ig_reels_media: reels.map((r) => ({ media: [media(r)] })) });
  write(join(act, "posts_1.json"), posts.map((p) => ({ media: p.media.map(media), title: mangle(p.title ?? ""), creation_timestamp: p.at })));
  const ins = join(base, "logged_information", "past_instagram_insights");
  write(join(ins, "stories.json"), { organic_insights_stories: stories.filter((s) => s.reach !== undefined).map(insight) });
  write(join(ins, "reels.json"), { organic_insights_reels: reels.filter((s) => s.reach !== undefined).map(insight) });
  for (const item of [...stories, ...reels, ...posts.flatMap((p) => p.media)]) {
    const path = join(base, ...item.uri.split("/"));
    mkdirSync(dirname(path), { recursive: true });
    if (opts.files) opts.files(path, item);
    else writeFileSync(path, "");
  }
  return base;
}

/** The HTML format of the same download: no JSON anywhere. */
export function writeHtmlExport(root: string): void {
  write(join(root, "your_instagram_activity", "media", "stories.html"), "<html></html>");
  write(join(root, "start_here.html"), "<html></html>");
}
