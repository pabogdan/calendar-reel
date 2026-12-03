/** Where the camera is at any frame, and how that becomes a CSS 3D transform of the grid. */
import { TILT, type Camera, type Shot, type Storyboard } from "./storyboard";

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

/** Pixel size of a cell when the whole year fits inside the safe area as a strip. */
export function stripCellPx(rows: number, view: View = { width: 1080, height: 1920 }, safe = SAFE): number {
  return Math.floor((view.height - safe.top - safe.bottom) / rows);
}
