/**
 * The shot list: opening clip, pull back and tilt, fly over the year, fade, the year as a strip from above.
 * Camera positions are in cell units: (row + 0.5, col + 0.5) is the centre of a cell.
 */
import type { GridCell } from "./cells";
import type { Resolved } from "./resolve";
import type { Config } from "./schema";

export type Camera = { row: number; col: number; rowsVisible: number; tilt: number };
export type ShotType = "opening" | "pullback" | "flyover" | "fade" | "strip";
export type Shot = { type: ShotType; start: number; frames: number; keys: { frame: number; camera: Camera }[] };
/** An event name on screen from `start` (absolute frame) for `frames`, beside its week `row`, on one side of the screen. */
export type Caption = { start: number; frames: number; text: string; row: number; side: "left" | "right" };
export type Storyboard = { fps: number; totalFrames: number; rows: number; shots: Shot[]; captions: Caption[] };

export const TILT = 65;
export const FLY_ROWS = 9;          // rows in view at the focus while flying: all seven columns fit the width
export const FLY_START_ROW = 3.5;     // the focus starts a few weeks in, so January fills the near part of the screen
export const OPEN_ROWS = 0.55;        // the opening square is a little taller than the screen, so it fills it
const SECONDS = { opening: 2, pullback: 2.5, fade: 0.5, strip: 4, minFlyover: 15, captionLead: 3.7, captionClear: 0.4, captionMin: 1 };

export function buildStoryboard(resolved: Resolved, cells: GridCell[], config: Config): Storyboard {
  const fps = config.output.fps;
  const f = (s: number) => Math.round(s * fps);
  const rows = Math.max(...cells.map((c) => c.row)) + 1;
  const cellOfDate = new Map(cells.map((c) => [c.date, c]));
  const openingEvent = resolved.opening && resolved.events.find((r) => r.event.id === resolved.opening!.eventId);
  const openingCell = openingEvent ? cellOfDate.get(openingEvent.event.date) : undefined;
  const hasOpening = !!resolved.opening;

  const fixed = (hasOpening ? f(SECONDS.opening) + f(SECONDS.pullback) : 0) + f(SECONDS.fade) + f(SECONDS.strip);
  const total = Math.max(f(config.maxSeconds), fixed + f(SECONDS.minFlyover));
  const lengths: [ShotType, number][] = [
    ...(hasOpening ? ([["opening", f(SECONDS.opening)], ["pullback", f(SECONDS.pullback)]] as [ShotType, number][]) : []),
    ["flyover", total - fixed],
    ["fade", f(SECONDS.fade)],
    ["strip", f(SECONDS.strip)],
  ];
  const starts = snapToBeats(lengths.map((_, i) => lengths.slice(0, i).reduce((n, [, l]) => n + l, 0)), total, config, fps);

  const flyStart: Camera = { row: FLY_START_ROW, col: 3.5, rowsVisible: FLY_ROWS, tilt: TILT };
  const flyEnd: Camera = { ...flyStart, row: rows - 0.5 };
  const openCam: Camera = { row: (openingCell?.row ?? 0) + 0.5, col: (openingCell?.col ?? 3) + 0.5, rowsVisible: OPEN_ROWS, tilt: 0 };
  const stripCam: Camera = { row: rows / 2, col: 3.5, rowsVisible: rows + 1, tilt: 0 };
  const still = (c: Camera, n: number) => [{ frame: 0, camera: c }, { frame: n, camera: c }];

  const captions: Caption[] = [];
  const shots: Shot[] = lengths.map(([type], i) => {
    const start = starts[i];
    const frames = (starts[i + 1] ?? total) - start;
    if (type === "opening") return { type, start, frames, keys: still(openCam, frames) };
    if (type === "pullback") return { type, start, frames, keys: [{ frame: 0, camera: openCam }, { frame: frames, camera: flyStart }] };
    if (type === "fade") return { type, start, frames, keys: still(flyEnd, frames) };
    if (type === "strip") return { type, start, frames, keys: still(stripCam, frames) };
    if (config.captions) captions.push(...flyoverCaptions(resolved, cellOfDate, rows, frames, start, f));
    return { type, start, frames, keys: [{ frame: 0, camera: flyStart }, { frame: frames, camera: flyEnd }] };
  });
  return { fps, totalFrames: total, rows, shots, captions };
}

/**
 * The camera flies at constant speed, so each featured event's week is passed at a known frame. Its name comes up
 * captionLead before that and is gone captionClear before; a name that would be on screen under captionMin is dropped.
 * Side: Monday to Wednesday left, Friday to Sunday right, Thursdays alternate. At most one name is on each side at a
 * time: a name takes the other side when its own is busy; when both are busy, the name already on its side leaves as
 * it comes, unless that would cut the earlier name below captionMin, in which case the new name is left out.
 */
function flyoverCaptions(resolved: Resolved, cellOfDate: Map<string, GridCell>, rows: number, frames: number,
  shotStart: number, f: (s: number) => number): Caption[] {
  const stops = new Map<number, { name: string; col: number }>();
  for (const r of resolved.events.filter((r) => r.feature)) {
    const cell = cellOfDate.get(r.event.date);
    if (cell && !stops.has(cell.row)) stops.set(cell.row, { name: r.event.name, col: cell.col });
  }
  const end = rows - 0.5;
  const out: Caption[] = [];
  for (const row of [...stops.keys()].sort((a, b) => a - b)) {
    const at = Math.max(FLY_START_ROW, row + 0.5);
    const pass = shotStart + Math.round((frames * (at - FLY_START_ROW)) / (end - FLY_START_ROW));
    const start = Math.max(shotStart, pass - f(SECONDS.captionLead));
    const stop = pass - f(SECONDS.captionClear);
    if (stop - start < f(SECONDS.captionMin)) continue;
    const { name, col } = stops.get(row)!;
    const preferred: Caption["side"] = col < 3 || (col === 3 && out.length % 2 === 0) ? "left" : "right";
    const other: Caption["side"] = preferred === "left" ? "right" : "left";
    const busy = (side: Caption["side"]) => out.find((c) => c.side === side && c.start + c.frames > start);
    let side = preferred;
    if (busy(preferred) && !busy(other)) side = other;
    const occupant = busy(side);
    if (occupant) {
      if (start - occupant.start < f(SECONDS.captionMin)) continue;
      occupant.frames = start - occupant.start;
    }
    out.push({ start, frames: stop - start, text: name, row, side });
  }
  return out;
}

/** Moves every shot boundary after the first to the nearest beat, keeping them in order. */
function snapToBeats(starts: number[], total: number, config: Config, fps: number): number[] {
  if (!config.tempo) return starts;
  const beat = (60 / config.tempo.bpm) * fps;
  const first = config.tempo.offset * fps;
  const out = [...starts];
  for (let i = 1; i < out.length; i++) {
    const k = Math.round((out[i] - first) / beat);
    let snapped = Math.round(first + k * beat);
    while (snapped <= out[i - 1]) snapped = Math.round(first + (Math.round((snapped - first) / beat) + 1) * beat);
    out[i] = Math.min(snapped, total - 1);
  }
  return out;
}
