/** Suggests which footage belongs to which event, by the night it was taken. The picker has the final say. */
import { nightDate } from "./dates";
import type { Config, Event, MediaItem } from "./schema";

export type MatchResult = { byEvent: Record<string, string[]>; unmatched: string[] };

const words = (text: string) => new Set(text.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length >= 3));

function pick(candidates: Event[], folder: string): Event {
  const inFolder = words(folder);
  return candidates.find((e) => [...words(e.name)].some((w) => inFolder.has(w))) ?? candidates[0];
}

export function matchMedia(events: Event[], media: MediaItem[], config: Config): MatchResult {
  const byEvent: Record<string, string[]> = {};
  const unmatched: string[] = [];
  const ordered = [...media].sort((a, b) => Date.parse(a.takenAt) - Date.parse(b.takenAt));
  for (const item of ordered) {
    const night = nightDate(item.takenAt, config.nightEndsAt);
    if (Number(night.slice(0, 4)) !== config.year) continue;
    const candidates = events.filter((e) => e.date <= night && night <= (e.until ?? e.date));
    if (!candidates.length) {
      unmatched.push(item.id);
      continue;
    }
    (byEvent[pick(candidates, item.folder).id] ??= []).push(item.id);
  }
  return { byEvent, unmatched };
}
