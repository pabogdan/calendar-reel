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
export type Caption = { start: number; frames: number; text: string };
export type Storyboard = { fps: number; totalFrames: number; rows: number; shots: Shot[]; captions: Caption[] };

export const TILT = 65;
export const FLY_ROWS = 9;          // rows in view at the focus while flying: all seven columns fit the width
export const FLY_START_ROW = 3.5;     // the focus starts a few weeks in, so January fills the near part of the screen
export const OPEN_ROWS = 0.55;        // the opening square is a little taller than the screen, so it fills it
const SECONDS = { opening: 2, pullback: 2.5, fade: 0.5, strip: 4, hold: 0.8, minFlyover: 15 };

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
    return { type, start, frames, keys: flyoverKeys(resolved, cellOfDate, rows, frames, f(SECONDS.hold), flyStart, start, config.captions ? captions : null) };
  });
  return { fps, totalFrames: total, rows, shots, captions };
}

/** Constant speed from the start row to the last week, holding over the row of each featured event. */
function flyoverKeys(resolved: Resolved, cellOfDate: Map<string, GridCell>, rows: number, frames: number, hold: number,
  base: Camera, shotStart: number, captions: Caption[] | null): Shot["keys"] {
  const stops = new Map<number, string>();
  for (const r of resolved.events.filter((r) => r.feature)) {
    const cell = cellOfDate.get(r.event.date);
    if (cell && !stops.has(cell.row)) stops.set(cell.row, r.event.name);
  }
  const rowsSorted = [...stops.keys()].sort((a, b) => a - b);
  const holdFrames = rowsSorted.length ? Math.min(hold, Math.floor((frames * 0.5) / rowsSorted.length)) : 0;
  const moving = frames - holdFrames * rowsSorted.length;
  const end = rows - 0.5;
  const keys: Shot["keys"] = [{ frame: 0, camera: base }];
  let held = 0;
  for (const row of rowsSorted) {
    // An event in the first weeks is held at the start: it is already close to the camera there.
    const at = Math.max(base.row, row + 0.5);
    const arrive = Math.round((moving * (at - base.row)) / (end - base.row)) + held;
    const camera = { ...base, row: at };
    if (arrive > keys.at(-1)!.frame) keys.push({ frame: arrive, camera });
    keys.push({ frame: arrive + holdFrames, camera });
    captions?.push({ start: shotStart + arrive, frames: holdFrames, text: stops.get(row)! });
    held += holdFrames;
  }
  if (keys.at(-1)!.frame < frames) keys.push({ frame: frames, camera: { ...base, row: end } });
  else keys.at(-1)!.frame = frames;
  return keys;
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
