/** How long a render takes: from the last render's speed before this one has got going, then from its own speed. */

/** Kept in the workspace after each finished render (render-stats.json). */
export type RenderStats = { secondsPerFrame: number };

/** A render's own speed is trusted once it is this far along and has run this long. */
const OWN_AFTER = { progress: 0.05, seconds: 5 };

/**
 * Seconds left of a render `progress` (0 to 1) of the way through `frames`, `elapsed` seconds after it began rendering.
 * Undefined when there is nothing to go on yet.
 */
export function secondsLeft(progress: number, elapsed: number, frames: number, last?: RenderStats): number | undefined {
  if (progress >= OWN_AFTER.progress && elapsed >= OWN_AFTER.seconds) return (elapsed * (1 - progress)) / progress;
  if (last) return last.secondsPerFrame * frames * (1 - progress);
  return undefined;
}

/** A whole render of `frames`, at the last render's speed. */
export function estimate(frames: number, last?: RenderStats): number | undefined {
  return last ? last.secondsPerFrame * frames : undefined;
}

/** "less than a minute", "about a minute", "about 7 minutes", "about 1 h 20 min". */
export function formatDuration(seconds: number): string {
  if (seconds < 45) return "less than a minute";
  if (seconds < 90) return "about a minute";
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `about ${minutes} minutes`;
  return `about ${Math.floor(minutes / 60)} h ${minutes % 60} min`;
}
