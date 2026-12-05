/**
 * The footage bed: a wide, shallow curve of the year's footage lying under the calendar during the fly-over.
 * Its axis runs along the flight under the calendar's middle column. Tiles are fixed in the year's space (grid px of
 * the flipped layout), so they stream past as the camera flies, and each shows footage from around its own week.
 */
import { PITCH } from "./camera";
import type { GridCell } from "./cells";

/** Sizes in grid px (one cell plus gap is 112), angles in degrees. */
export const BED = {
  radius: 2000,  // a wide, shallow curve
  depth: 300,    // the curve's lowest line lies this far under the calendar
  arcDeg: 42,    // either side of the lowest line: the sides rise gently past the calendar's level
  tile: 280,
  ahead: 9000,   // drawn this far ahead of the focus: past the furthest week in view and past the year's end
  behind: 1300,  // and this far behind it, down to the bottom of the screen
} as const;

const PER_WEEK = 12;

/** For each week row, up to 12 media ids nearest in date to that week (ties keep media order). */
export function weekFootage(media: Record<string, { day: string }>, cells: GridCell[]): string[][] {
  const rowOf = new Map(cells.map((c) => [c.date, c.row]));
  const rows = cells.length ? Math.max(...cells.map((c) => c.row)) + 1 : 0;
  const dated = Object.entries(media).flatMap(([id, m]) => (rowOf.has(m.day) ? [{ id, row: rowOf.get(m.day)! }] : []));
  return Array.from({ length: rows }, (_, r) =>
    dated.map((d, i) => ({ ...d, i })).sort((a, b) => Math.abs(a.row - r) - Math.abs(b.row - r) || a.i - b.i)
      .slice(0, PER_WEEK).map((d) => d.id));
}

const POOL = 24;
const dayNumber = (date: string) => Date.parse(`${date}T00:00:00Z`) / 86_400_000;

/** A small seeded random generator (mulberry32), so a seed always deals the same bed. */
function random(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** How far from its own week the bed's footage for a week may come: nearest first, from six weeks either side, or from any time. */
export const BED_REACH = { week: 0, season: 42, year: Infinity } as const;
export type BedReach = keyof typeof BED_REACH;
/** Shots from one day a week takes before it takes more from any day: a burst of near-identical photos fills no week. */
const PER_DAY = 2;

const hash = (text: string) => [...text].reduce((h, ch) => (Math.imul(h, 31) + ch.charCodeAt(0)) >>> 0, 7);

/**
 * For each week row, 12 ids from the owner's bed folders, shuffled with `seed`. A week first takes up to two shots from
 * each day, nearest days first (with a wider `reach`, the days within it in random order), and only then more from any
 * one day; which shots of a day it takes differs from week to week. Undated footage counts as farthest of all. The same
 * pool, cells, seed and reach always give the same table.
 */
export function bedFootage(pool: { id: string; day?: string }[], cells: GridCell[], seed: number, reach: BedReach = "week"): string[][] {
  const rows = cells.length ? Math.max(...cells.map((c) => c.row)) + 1 : 0;
  const window = BED_REACH[reach];
  const days = new Map<string, number[]>();   // day to the pool positions of its footage; undated footage each on its own
  pool.forEach((p, i) => {
    const key = p.day ?? `?${i}`;
    days.set(key, [...(days.get(key) ?? []), i]);
  });
  return Array.from({ length: rows }, (_, r) => {
    const week = cells.filter((c) => c.row === r);
    const mid = week.reduce((n, c) => n + dayNumber(c.date), 0) / week.length;
    const ranked: { i: number; tier: number; d: number }[] = [];
    for (const [day, members] of days) {
      const away = day.startsWith("?") ? Infinity : Math.abs(dayNumber(day) - mid);
      const pick = random(hash(`${seed}:${r}:${day}`));
      // Within the reach, days come in random order (a whole year at most, so "any time" is still a random order).
      const d = away !== Infinity && away <= window ? pick() * Math.min(window, 366) : away;
      const order = [...members];
      for (let k = order.length - 1; k > 0; k--) {
        const j = Math.floor(pick() * (k + 1));
        [order[k], order[j]] = [order[j], order[k]];
      }
      order.forEach((i, k) => ranked.push({ i, tier: k < PER_DAY ? 0 : k, d }));
    }
    const near = ranked
      .sort((a, b) => a.tier - b.tier || a.d - b.d || a.i - b.i)
      .slice(0, POOL)
      .map((p) => pool[p.i].id);
    const next = random(seed * 1000 + r);
    for (let i = near.length - 1; i > 0; i--) {
      const j = Math.floor(next() * (i + 1));
      [near[i], near[j]] = [near[j], near[i]];
    }
    return near.slice(0, PER_WEEK);
  });
}

/** `key` is `${k}:${a}`: the tile row, then the position round the curve (0 under the middle column). */
export type BedTile = { key: string; media: string; left: number; top: number; transform: string; opacity: number };

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const mod = (n: number, m: number) => ((n % m) + m) % m;

/** The tiles to draw with the camera's focus on `camRow`, opacity applied; fully faded tiles are left out. */
export function bedTiles(camRow: number, rows: number, table: string[][], gridWidth: number): BedTile[] {
  if (!table.some((list) => list.length)) return [];
  const { radius, depth, arcDeg, tile, ahead, behind } = BED;
  const yFocus = (rows - camRow) * PITCH;
  const step = (tile / radius) * (180 / Math.PI);
  const around = Math.floor(arcDeg / step);
  const tiles: BedTile[] = [];
  for (let k = Math.floor((yFocus - ahead) / tile); k <= Math.ceil((yFocus + behind) / tile); k++) {
    const top = k * tile;
    const week = Math.min(rows - 1, Math.max(0, Math.round(rows - (top + tile / 2) / PITCH)));
    const list = table[week];
    const dist = Math.max(0, yFocus - top) / ahead;
    // Full strength near the camera, dimming to half with distance, gone only at the very end: no edge where it stops.
    const far = (1 - 0.5 * smooth(0, 0.8, dist)) * (1 - smooth(0.8, 1, dist));
    for (let a = -around; a <= around; a++) {
      const opacity = far * (1 - smooth(0.3, 0.95, Math.abs(a) / around));
      if (opacity <= 0 || !list.length) continue;
      tiles.push({
        key: `${k}:${a}`,
        media: list[((a + around) * 5 + mod(k, 9) * 3) % list.length],
        left: gridWidth / 2 - tile / 2,
        top,
        // Tiles face the camera; back faces are never hidden (hiding them culled every tile in the spike).
        transform: `translateZ(${radius - depth}px) rotateY(${180 + a * step}deg) translateZ(${radius}px) rotateY(180deg)`,
        opacity,
      });
    }
  }
  return tiles;
}
