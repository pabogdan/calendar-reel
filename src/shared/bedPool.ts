/** Which bed stills are in use: from the chosen folders, this year's or undated, not hidden. Shared by server and picker. */
import type { BedItem, Config, Picks } from "./schema";

const norm = (p: string) => p.replace(/\\/g, "/").replace(/\/+$/, "").toLowerCase();

/** Whether `path` lies inside `folder` (separators and letter case ignored, as on Windows). */
export const inFolder = (folder: string, path: string) => norm(path).startsWith(`${norm(folder)}/`);

/** Empty means the bed falls back to the footage dated around each week. */
export function bedPool(state: { bed: BedItem[]; picks: Picks; config: Config }): BedItem[] {
  const folders = state.picks.bed?.folders ?? [];
  const hidden = new Set(state.picks.hidden);
  return state.bed.filter((b) => folders.some((f) => inFolder(f, b.path)) && !hidden.has(b.id)
    && (!b.day || Number(b.day.slice(0, 4)) === state.config.year));
}
