/** How many events are named in the fly-over, and how many of those names the fly-over can actually show. */
import type { State } from "../server/state";
import { buildStoryboard } from "../shared/storyboard";

export function namedFit(state: Pick<State, "resolved" | "cells" | "config">): { named: number; fit: number } {
  const named = state.resolved.events.filter((r) => r.feature).length;
  const fit = buildStoryboard(state.resolved, state.cells, state.config).captions.length;
  return { named, fit };
}
