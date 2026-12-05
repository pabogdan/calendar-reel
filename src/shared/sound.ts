/**
 * The reel's sound: only the clips that fill the screen are heard, the opening and each dive. Squares in the fly-over
 * stay silent: dozens play at once. The sound follows the camera, so nothing starts or stops with a click.
 */
import type { Storyboard } from "./storyboard";

/** The opening's first moment, in seconds: a cut straight into sound clicks. */
const FADE_IN = 0.2;

const smooth = (t: number) => {
  const x = Math.min(1, Math.max(0, t));
  return x * x * (3 - 2 * x);
};

/**
 * How loud the clip that fills the screen is at `frame`, from 0 to 1: the opening at full volume, fading out as the
 * camera pulls back; a dive rising as the camera goes down into its square, full while there, falling as it climbs out.
 * 0 everywhere else.
 */
export function clipVolume(sb: Storyboard, frame: number): number {
  const shot = sb.shots.find((s) => frame >= s.start && frame < s.start + s.frames);
  if (!shot) return 0;
  const local = frame - shot.start;
  if (shot.type === "opening") return smooth((local + 1) / Math.max(1, FADE_IN * sb.fps));
  if (shot.type === "pullback") return 1 - smooth(local / shot.frames);
  if (shot.type === "dive" && shot.clip) {
    const [, down, held] = shot.keys;
    if (local < down.frame) return smooth(local / Math.max(1, down.frame));
    if (local <= held.frame) return 1;
    return 1 - smooth((local - held.frame) / Math.max(1, shot.frames - held.frame));
  }
  return 0;
}
