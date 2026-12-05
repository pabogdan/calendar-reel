/**
 * Turning a photo or clip that is stored the wrong way round. The turn belongs to the footage, not to a square: one that
 * is sideways is sideways everywhere, so it is kept once per media id (`rotations` in picks.json) and applied wherever
 * the footage is drawn. Nothing is re-encoded: the picture is turned on screen and in the render.
 */
import type { Picks } from "./schema";

export type Turn = 0 | 90 | 180 | 270;

/** Clockwise degrees the footage is turned by. */
export const turnOf = (picks: Pick<Picks, "rotations">, id: string): Turn => picks.rotations?.[id] ?? 0;

/**
 * The CSS transform that turns the footage in its box. In a square box (every square in the grid and the reel) a quarter
 * turn fits exactly. In a box shaped like the footage (`aspect` = width / height as stored), a quarter turn also shrinks
 * it so the turned picture still fits.
 */
export function turnTransform(turn: Turn, aspect = 1): string | undefined {
  if (!turn) return undefined;
  const quarter = turn === 90 || turn === 270;
  const fit = quarter && aspect !== 1 ? Math.min(aspect, 1 / aspect) : 1;
  return fit === 1 ? `rotate(${turn}deg)` : `rotate(${turn}deg) scale(${Number(fit.toFixed(4))})`;
}
