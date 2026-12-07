/** Where the camera is at any frame, and how that becomes a CSS 3D transform of the grid. */
import { OPEN_ROWS, TILT, type Camera, type Shot, type Storyboard } from "./storyboard";

/** Size of one cell in the grid's own layout, before the camera scales it. */
export const BASE = { cellPx: 100, gapPx: 12 } as const;
export const PITCH = BASE.cellPx + BASE.gapPx;
export const SAFE = { top: 250, bottom: 350 } as const;
const PERSPECTIVE = 1400;
const FADE_IN = 15;
const FADE_OUT_OF_BLACK = 10;

type View = { width: number; height: number };

const ease = (t: number) => (1 - Math.cos(Math.PI * t)) / 2;
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

function along(shot: Shot, local: number): Camera {
  const keys = shot.keys;
  const i = Math.max(0, keys.findIndex((k, j) => j === keys.length - 1 || keys[j + 1].frame > local));
  const a = keys[i];
  const b = keys[Math.min(i + 1, keys.length - 1)];
  if (b.frame === a.frame) return a.camera;
  const raw = Math.min(1, Math.max(0, (local - a.frame) / (b.frame - a.frame)));
  const t = shot.type === "flyover" ? raw : ease(raw);
  // Zoom feels even when it changes geometrically, so rowsVisible is mixed on a log scale.
  return {
    row: mix(a.camera.row, b.camera.row, t),
    col: mix(a.camera.col, b.camera.col, t),
    rowsVisible: Math.exp(mix(Math.log(a.camera.rowsVisible), Math.log(b.camera.rowsVisible), t)),
    tilt: mix(a.camera.tilt, b.camera.tilt, t),
  };
}

export function cameraAt(sb: Storyboard, frame: number): Camera & { shot: Shot["type"]; fade: number } {
  const f = Math.min(Math.max(0, frame), sb.totalFrames - 1);
  const shot = sb.shots.find((s) => f < s.start + s.frames) ?? sb.shots.at(-1)!;
  const local = f - shot.start;
  let fade = 0;
  if (shot.type === "fade") fade = local / shot.frames;
  else if (shot.type === "strip") fade = Math.max(0, 1 - local / FADE_OUT_OF_BLACK);
  else if (shot === sb.shots[0] && shot.type === "flyover") fade = Math.max(0, 1 - local / FADE_IN);
  return { ...along(shot, local), shot: shot.type, fade };
}

/**
 * The transform for the grid container (transform-origin 0 0, laid out at PITCH per cell).
 * `flipped`: rows run upwards, so that while tilted the weeks still to come lie towards the horizon.
 */
export function cameraTransform(cam: Camera, view: View, rows: number, flipped: boolean): string {
  const { scale, x, y, cy } = lens(cam, view, rows, flipped);
  return `translate(${view.width / 2}px, ${cy}px) perspective(${PERSPECTIVE}px) rotateX(${cam.tilt}deg) scale(${scale}) translate(${-x}px, ${-y}px)`;
}

/** The numbers behind cameraTransform: grid scale, the grid point at the focus, and the focus's height on screen. */
function lens(cam: Camera, view: View, rows: number, flipped: boolean) {
  const usable = view.height - SAFE.top - SAFE.bottom;
  const scale = usable / (cam.rowsVisible * PITCH);
  // A square sits at the start of its pitch, so its centre is half a gap before the pitch's centre.
  const x = cam.col * PITCH - BASE.gapPx / 2;
  const y = (flipped ? rows - cam.row : cam.row) * PITCH - BASE.gapPx / 2;
  const flatCentre = SAFE.top + usable / 2;
  const cy = mix(flatCentre, view.height * 0.62, Math.min(1, cam.tilt / TILT));
  return { scale, x, y, cy };
}

/** A box inside a square, as fractions of its side. */
export type Box = { left: number; top: number; width: number; height: number };
/** Closer than this (rows in view), the opening's or a dive's clip starts to grow from its square into the screen's shape. */
const FILL_FROM = 1.1;
/** How far past the screen's edges the clip reaches, in px. */
const EDGE_PX = 6;

/**
 * The part of a square of the flipped calendar that is on screen, as a box around it (a tilted camera sees a trapezoid
 * of the calendar: the box holds all of it). The inverse of the projection in projectRow.
 */
function onScreenPart(cam: Camera, view: View, rows: number, cell: { row: number; col: number }): Box {
  const { scale, x, y, cy } = lens(cam, view, rows, true);
  const a = (cam.tilt * Math.PI) / 180;
  const squareLeft = cell.col * PITCH;
  const squareTop = (rows - 1 - cell.row) * PITCH;
  /** A point of the screen on the calendar, in the square's fractions; past the horizon, as far ahead as there is. */
  const toSquare = (sx: number, sy: number) => {
    const d = sy - cy;
    const den = Math.cos(a) + (d * Math.sin(a)) / PERSPECTIVE;
    if (den <= 1e-9) return { fx: sx < view.width / 2 ? -Infinity : Infinity, fy: -Infinity };
    const Y = d / den;
    const w = 1 - (Y * Math.sin(a)) / PERSPECTIVE;
    return { fx: (x + ((sx - view.width / 2) * w) / scale - squareLeft) / BASE.cellPx, fy: (y + Y / scale - squareTop) / BASE.cellPx };
  };
  // A few px past the screen's edges: a box ending exactly there lets the square's colour bleed into the outermost pixels.
  const [l, t, r, b] = [-EDGE_PX, -EDGE_PX, view.width + EDGE_PX, view.height + EDGE_PX];
  const corners = [toSquare(l, t), toSquare(r, t), toSquare(l, b), toSquare(r, b)];
  const clamp = (n: number) => Math.min(1, Math.max(0, n));
  const left = clamp(Math.min(...corners.map((c) => c.fx)));
  const right = clamp(Math.max(...corners.map((c) => c.fx)));
  const top = clamp(Math.min(...corners.map((c) => c.fy)));
  const bottom = clamp(Math.max(...corners.map((c) => c.fy)));
  return { left, top, width: Math.max(0, right - left), height: Math.max(0, bottom - top) };
}

/** How far the opening's or a dive's clip has grown from its square into the screen: 0 from afar, 1 all the way in. */
export function clipFill(cam: Camera): number {
  return ease(Math.min(1, Math.max(0, Math.log(FILL_FROM / cam.rowsVisible) / Math.log(FILL_FROM / OPEN_ROWS))));
}

/**
 * Where the opening's or a dive's clip is drawn inside its square (`cell`, in a calendar of `rows` weeks): the whole
 * square from afar (cropped square, like every other square), closing in on the part of the square on screen as the
 * camera comes in. All the way in that part is the screen, so a clip shaped like the screen shows whole instead of its
 * middle blown up; on the way, the box always holds what is on screen of the square, so the square's colour never shows.
 */
export function clipBox(cam: Camera, view: View, rows: number, cell: { row: number; col: number }): Box {
  const t = clipFill(cam);
  if (t === 0) return { left: 0, top: 0, width: 1, height: 1 };
  const part = onScreenPart(cam, view, rows, cell);
  return { left: mix(0, part.left, t), top: mix(0, part.top, t), width: mix(1, part.width, t), height: mix(1, part.height, t) };
}

/**
 * Where a week of the flipped (tilted) calendar appears on screen: the height of its squares' centres, and the x of
 * the calendar's outer left and right edges there. The same projection as cameraTransform, done by hand.
 */
export function projectRow(cam: Camera, view: View, rows: number, row: number): { y: number; left: number; right: number } {
  const { scale, x, y, cy } = lens(cam, view, rows, true);
  const a = (cam.tilt * Math.PI) / 180;
  const Y = scale * ((rows - 1 - row) * PITCH + BASE.cellPx / 2 - y);
  const w = 1 - (Y * Math.sin(a)) / PERSPECTIVE;
  const sx = (px: number) => view.width / 2 + (scale * (px - x)) / w;
  return { y: cy + (Y * Math.cos(a)) / w, left: sx(0), right: sx(7 * PITCH - BASE.gapPx) };
}

/** Rows worth drawing: those between the focus and the bottom of the screen, and far ahead towards the horizon when tilted. */
export function visibleRows(cam: Camera, rows: number): [number, number] {
  const tilted = cam.tilt >= 30;
  const behind = tilted ? 6 : cam.rowsVisible * 0.75 + 1;
  const ahead = tilted ? cam.rowsVisible * 4 : cam.rowsVisible * 0.75 + 1;
  return [Math.max(0, Math.floor(cam.row - behind)), Math.min(rows - 1, Math.ceil(cam.row + ahead))];
}

/**
 * The closing screen, on the rule of thirds: the strip, the whole year from top to bottom of the frame `margin` px from
 * its edges (the squares carry no text, so they may reach past the safe area), centred on the line `centreX` across;
 * the counts centred on the line `textX` across, ending `labelRoom` px before the strip, where its month labels sit.
 */
export const CLOSING = { margin: 48, centreX: 2 / 3, textX: 1 / 3, labelRoom: 60 } as const;

/** The camera that frames the closing strip as CLOSING says, seen from straight above. */
export function closingCamera(rows: number, view: View): Camera {
  const gridHeight = rows * PITCH - BASE.gapPx;
  const scale = (view.height - 2 * CLOSING.margin) / gridHeight;
  const usable = view.height - SAFE.top - SAFE.bottom;
  const focusY = SAFE.top + usable / 2;   // where lens puts the camera's row when flat
  // lens shows grid point (col * PITCH - gap / 2, row * PITCH - gap / 2) at (width / 2, focusY): solve for the grid's centre.
  const row = (gridHeight / 2 + BASE.gapPx / 2 - (view.height / 2 - focusY) / scale) / PITCH;
  const col = ((7 * PITCH - BASE.gapPx) / 2 + BASE.gapPx / 2 - (view.width * CLOSING.centreX - view.width / 2) / scale) / PITCH;
  return { row, col, rowsVisible: usable / (scale * PITCH), tilt: 0 };
}

/** The closing counts' box: centred on CLOSING.textX, as wide as it can be without reaching the strip's month labels. */
export function closingTextBox(view: View, stripLeft: number): { left: number; width: number } {
  const centre = view.width * CLOSING.textX;
  const half = Math.min(centre, stripLeft - CLOSING.labelRoom - centre);
  return { left: centre - half, width: 2 * half };
}

/** Where the whole (unflipped) calendar sits on screen under a flat camera: its outer edges in px. */
export function stripBox(cam: Camera, view: View, rows: number): { top: number; bottom: number; left: number; right: number } {
  const { scale, x, y, cy } = lens(cam, view, rows, false);
  return {
    top: cy - scale * y, bottom: cy + scale * (rows * PITCH - BASE.gapPx - y),
    left: view.width / 2 - scale * x, right: view.width / 2 + scale * (7 * PITCH - BASE.gapPx - x),
  };
}
