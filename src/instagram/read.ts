/**
 * Reads an Instagram data download (the JSON format): every story, reel and post item the person made, with when it was
 * posted, its caption, how many accounts it reached and where it was filmed, where Instagram kept those. Messages, likes
 * and everything else in the download are never opened.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

export type IgItem = {
  kind: "story" | "reel" | "post";
  /** The path inside the download, as Instagram names it (media/stories/202609/123.mp4). */
  uri: string;
  /** Where the file is on disk. */
  path: string;
  /** When it was posted, in Unix seconds. The files carry no capture time of their own. */
  at: number;
  video: boolean;
  caption?: string;
  /** Accounts reached, from the insights Instagram keeps for professional accounts. */
  reach?: number;
  gps?: { lat: number; lon: number };
};

const ACTIVITY = "your_instagram_activity";
const VIDEO = /\.(mp4|mov|m4v)$/i;

/** Instagram writes text as UTF-8 bytes read back as Latin-1 ("BrÃ¢ncuÈi"): undone here. */
export function fixText(s: string): string {
  if (![...s].every((c) => c.charCodeAt(0) < 256)) return s;
  const fixed = Buffer.from(s, "latin1").toString("utf8");
  return fixed.includes("�") ? s : fixed;
}

/** The download's own folders: the one given, or those inside it (a large download comes in several parts). */
function roots(dir: string): string[] {
  const found: string[] = [];
  const look = (d: string, depth: number) => {
    if (existsSync(join(d, ACTIVITY))) return void found.push(d);
    if (depth === 0) return;
    for (const e of readdirSync(d, { withFileTypes: true })) if (e.isDirectory()) look(join(d, e.name), depth - 1);
  };
  look(dir, 2);
  return found;
}

const readJson = (file: string): unknown => (existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : undefined);

/** A list held directly, or under the first key of an object ({"ig_stories": [...]}). */
function listOf(value: unknown): any[] {
  if (Array.isArray(value)) return value;
  if (value && typeof value === "object") {
    const first = Object.values(value)[0];
    if (Array.isArray(first)) return first;
  }
  return [];
}

type Raw = { uri?: string; creation_timestamp?: number; title?: string; media_metadata?: Record<string, { exif_data?: Record<string, unknown>[] }> };

function gpsOf(m: Raw): IgItem["gps"] {
  for (const meta of Object.values(m.media_metadata ?? {})) {
    for (const e of meta?.exif_data ?? []) {
      if (typeof e.latitude === "number" && typeof e.longitude === "number") return { lat: e.latitude, lon: e.longitude };
    }
  }
  return undefined;
}

function reachByUri(base: string): Map<string, number> {
  const out = new Map<string, number>();
  for (const name of ["stories.json", "reels.json"]) {
    for (const row of listOf(readJson(join(base, "logged_information", "past_instagram_insights", name)))) {
      const uri = row?.media_map_data?.["Media thumbnail"]?.uri;
      const reach = Number(row?.string_map_data?.["Accounts reached"]?.value);
      if (typeof uri === "string" && Number.isFinite(reach)) out.set(uri, reach);
    }
  }
  return out;
}

export function readExport(dir: string): IgItem[] {
  const bases = roots(dir);
  if (!bases.length) throw new Error(`No Instagram download found in ${dir}: expected a folder holding "${ACTIVITY}". Unpack the zip first.`);
  const mediaDirs = bases.map((b) => join(b, ACTIVITY, "media")).filter(existsSync);
  const hasJson = mediaDirs.some((d) => readdirSync(d).some((f) => f.endsWith(".json")));
  if (!hasJson) {
    throw new Error("This download is in the HTML format. Ask Instagram for a new one in the JSON format (Accounts Centre > Your information and permissions > Download your information > Format: JSON).");
  }

  const located = (uri: string) => bases.map((b) => join(b, ...uri.split("/"))).find(existsSync);
  const reach = new Map(bases.flatMap((b) => [...reachByUri(b)]));
  const seen = new Set<string>();
  const items: IgItem[] = [];
  const add = (kind: IgItem["kind"], m: Raw, caption?: string) => {
    if (typeof m.uri !== "string" || typeof m.creation_timestamp !== "number" || seen.has(m.uri)) return;
    const path = located(m.uri);
    if (!path) return;
    seen.add(m.uri);
    const text = fixText(m.title || caption || "").trim();
    const item: IgItem = { kind, uri: m.uri, path, at: m.creation_timestamp, video: VIDEO.test(m.uri) };
    if (text) item.caption = text;
    if (reach.has(m.uri)) item.reach = reach.get(m.uri);
    const gps = gpsOf(m);
    if (gps) item.gps = gps;
    items.push(item);
  };

  for (const media of mediaDirs) {
    for (const s of listOf(readJson(join(media, "stories.json")))) add("story", s);
    for (const r of listOf(readJson(join(media, "reels.json")))) for (const m of r?.media ?? []) add("reel", m);
    for (const file of readdirSync(media).filter((f) => /^posts(_\d+)?\.json$/.test(f)).sort()) {
      for (const p of listOf(readJson(join(media, file)))) for (const m of p?.media ?? []) add("post", m, p.title);
    }
  }
  return items.sort((a, b) => a.at - b.at);
}
