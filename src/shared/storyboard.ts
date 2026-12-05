/**
 * The shot list: opening clip, pull back and tilt, fly over the year (diving into chosen clips on the way), fade, the
 * year as a strip from above. Camera positions are in cell units: (row + 0.5, col + 0.5) is the centre of a cell.
 */
import { closingCamera } from "./camera";
import type { GridCell } from "./cells";
import type { Resolved } from "./resolve";
import type { Config, ItemRef } from "./schema";

export type Camera = { row: number; col: number; rowsVisible: number; tilt: number };
export type ShotType = "opening" | "pullback" | "flyover" | "dive" | "fade" | "strip";
/** A clip played full screen in its square: the opening's, or a dive's. */
export type Clip = ItemRef & { eventId: string; date: string };
/**
 * `clip`: on a dive, what plays in its square. A dive's four keys: the fly-over where it left off, down in the square, still
 * there when the clip has played, and back where it left off.
 */
export type Shot = { type: ShotType; start: number; frames: number; keys: { frame: number; camera: Camera }[]; clip?: Clip };
/**
 * An event name on screen from `start` (absolute frame) for `frames`, beside its week `row`, on one side of the screen.
 * `kind`: the event's kind, whose colour marks the name.
 */
export type Caption = { start: number; frames: number; text: string; kind: string; row: number; side: "left" | "right" };
export type Storyboard = { fps: number; totalFrames: number; rows: number; shots: Shot[]; captions: Caption[] };

export const TILT = 55;         // degrees the calendar leans away while flying: lower looks more from above, so squares read better
export const FLY_ROWS = 9;          // rows in view at the focus while flying: all seven columns fit the width
export const FLY_START_ROW = 3.5;     // the focus starts a few weeks in, so January fills the near part of the screen
export const OPEN_ROWS = 0.55;        // the opening square is a little taller than the screen, so it fills it
const SECONDS = {
  opening: 2, pullback: 2.5, fade: 0.5, strip: 6, minFlyover: 15, captionLead: 3.7, captionClear: 0.4, captionMin: 1,
  // A dive: down into the square, the clip full screen (an untrimmed clip plays `dive`), and back up.
  dive: 3, diveIn: 1.2, diveOut: 1.2,
  // A trimmed opening or dive plays its trim, within these bounds.
  clipMin: 1, clipMax: 10,
};

/** How long a full-screen clip is held: its trimmed length, within clipMin and clipMax; `untrimmed` when it has no trim. */
export function clipSeconds(ref: ItemRef | undefined, untrimmed: number): number {
  if (ref?.in === undefined || ref.out === undefined) return untrimmed;
  return Math.min(SECONDS.clipMax, Math.max(SECONDS.clipMin, ref.out - ref.in));
}

type Planned = { type: ShotType; frames: number; keys: (frames: number) => Shot["keys"]; clip?: Clip; flight?: [number, number] };

export function buildStoryboard(resolved: Resolved, cells: GridCell[], config: Config): Storyboard {
  const fps = config.output.fps;
  const f = (s: number) => Math.round(s * fps);
  const rows = Math.max(...cells.map((c) => c.row)) + 1;
  const cellOfDate = new Map(cells.map((c) => [c.date, c]));
  const openingCell = resolved.opening ? cellOfDate.get(resolved.opening.date) : undefined;
  const hasOpening = !!resolved.opening;

  // The fly-over's length is what maxSeconds leaves with a two-second opening. A longer opening and the dives make the reel
  // longer instead of the flight faster.
  const base = (hasOpening ? f(SECONDS.opening) + f(SECONDS.pullback) : 0) + f(SECONDS.fade) + f(SECONDS.strip);
  const flyFrames = Math.max(f(config.maxSeconds) - base, f(SECONDS.minFlyover));
  const end = rows - 0.5;
  /** Frames of flying (dives left out) until the focus reaches row `at`. */
  const flight = (at: number) => Math.round((flyFrames * (at - FLY_START_ROW)) / (end - FLY_START_ROW));
  const flyAt = (row: number): Camera => ({ row, col: 3.5, rowsVisible: FLY_ROWS, tilt: TILT });
  const openCam: Camera = { row: (openingCell?.row ?? 0) + 0.5, col: (openingCell?.col ?? 3) + 0.5, rowsVisible: OPEN_ROWS, tilt: 0 };
  const stripCam = closingCamera(rows, config.output);
  const still = (c: Camera, n: number) => [{ frame: 0, camera: c }, { frame: n, camera: c }];

  const plan: Planned[] = [];
  if (hasOpening) {
    plan.push({ type: "opening", frames: f(clipSeconds(resolved.opening, SECONDS.opening)), keys: (n) => still(openCam, n) });
    plan.push({ type: "pullback", frames: f(SECONDS.pullback), keys: (n) => [{ frame: 0, camera: openCam }, { frame: n, camera: flyAt(FLY_START_ROW) }] });
  }
  let row = FLY_START_ROW;
  const flyTo = (to: number) => {
    const from = row;
    const [a, b] = [flight(from), flight(to)];
    if (b > a) plan.push({ type: "flyover", frames: b - a, flight: [a, b], keys: (n) => [{ frame: 0, camera: flyAt(from) }, { frame: n, camera: flyAt(to) }] });
    row = to;
  };
  // Each dive leaves the fly-over when the focus reaches its week, early January's at the fly-over's start.
  const dives = (resolved.dives ?? [])
    .flatMap((clip) => {
      const cell = cellOfDate.get(clip.date);
      return cell ? [{ clip, cell, at: Math.min(end, Math.max(FLY_START_ROW, cell.row + 0.5)) }] : [];
    })
    .sort((x, y) => x.at - y.at || x.clip.date.localeCompare(y.clip.date));
  for (const d of dives) {
    flyTo(d.at);
    const down = f(SECONDS.diveIn);
    const held = down + f(clipSeconds(d.clip, SECONDS.dive));
    const here = flyAt(d.at);
    const there: Camera = { row: d.cell.row + 0.5, col: d.cell.col + 0.5, rowsVisible: OPEN_ROWS, tilt: 0 };
    plan.push({
      type: "dive", frames: held + f(SECONDS.diveOut), clip: d.clip,
      keys: (n) => [{ frame: 0, camera: here }, { frame: Math.min(down, n), camera: there }, { frame: Math.min(held, n), camera: there }, { frame: n, camera: here }],
    });
  }
  flyTo(end);
  plan.push({ type: "fade", frames: f(SECONDS.fade), keys: (n) => still(flyAt(end), n) });
  plan.push({ type: "strip", frames: f(SECONDS.strip), keys: (n) => still(stripCam, n) });

  const total = plan.reduce((n, p) => n + p.frames, 0);
  const starts = snapToBeats(plan.map((_, i) => plan.slice(0, i).reduce((n, p) => n + p.frames, 0)), total, config, fps);
  const shots: Shot[] = plan.map((p, i) => {
    const start = starts[i];
    const frames = (starts[i + 1] ?? total) - start;
    return { type: p.type, start, frames, keys: p.keys(frames), ...(p.clip ? { clip: p.clip } : {}) };
  });
  const flying = plan.flatMap((p, i) => (p.flight ? [{ a: p.flight[0], b: p.flight[1], shot: shots[i] }] : []));
  const captions = config.captions
    ? flyoverCaptions(resolved, cellOfDate, rows, flyFrames, 0, f).flatMap((c) => onScreen(c, flying, f(SECONDS.captionMin)))
    : [];
  return { fps, totalFrames: total, rows, shots, captions };
}

/**
 * A name timed in flying frames, placed on the reel's frames. A name that would run into a dive keeps its longer side of
 * the dive (shown before it, or after); a part under `min` frames is left out.
 */
function onScreen(c: Caption, flying: { a: number; b: number; shot: Shot }[], min: number): Caption[] {
  const at = (t: number, last: boolean) => flying.find((s) => (last ? t > s.a && t <= s.b : t >= s.a && t < s.b));
  const real = (t: number, s: { a: number; b: number; shot: Shot }) => s.shot.start + Math.round(((t - s.a) * s.shot.frames) / (s.b - s.a));
  const first = at(c.start, false);
  const last = at(c.start + c.frames, true);
  if (!first || !last) return [];
  const before = { start: real(c.start, first), end: first === last ? real(c.start + c.frames, last) : first.shot.start + first.shot.frames };
  const after = { start: last.shot.start, end: real(c.start + c.frames, last) };
  const kept = first === last || before.end - before.start >= after.end - after.start ? before : after;
  return kept.end - kept.start >= min ? [{ ...c, start: kept.start, frames: kept.end - kept.start }] : [];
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
  const stops = new Map<number, { name: string; kind: string; col: number }>();
  for (const r of resolved.events.filter((r) => r.feature)) {
    const cell = cellOfDate.get(r.event.date);
    if (cell && !stops.has(cell.row)) stops.set(cell.row, { name: r.event.name, kind: r.event.kind, col: cell.col });
  }
  const end = rows - 0.5;
  const out: Caption[] = [];
  for (const row of [...stops.keys()].sort((a, b) => a - b)) {
    const at = Math.max(FLY_START_ROW, row + 0.5);
    const pass = shotStart + Math.round((frames * (at - FLY_START_ROW)) / (end - FLY_START_ROW));
    const start = Math.max(shotStart, pass - f(SECONDS.captionLead));
    const stop = pass - f(SECONDS.captionClear);
    if (stop - start < f(SECONDS.captionMin)) continue;
    const { name, kind, col } = stops.get(row)!;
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
    out.push({ start, frames: stop - start, text: name, kind, row, side });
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
