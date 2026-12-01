/** Saves picks one edit at a time, each applied to the latest saved picks, so quick clicks never undo each other. */
import type { Picks } from "../shared/schema";

type Saved<S> = S & { picks: Picks };

export function createSaver<S>(
  api: { savePicks: (p: Picks) => Promise<Saved<S>> },
  initial: Picks,
  onSaved: (state: Saved<S>) => void,
  onError: (message: string) => void,
) {
  let latest = initial;
  let queue: Promise<void> = Promise.resolve();
  return {
    current: () => latest,
    /** Resets the starting point, e.g. after the state was loaded again. */
    reset: (picks: Picks) => {
      latest = picks;
    },
    edit(change: (p: Picks) => Picks): Promise<void> {
      queue = queue.then(async () => {
        try {
          const state = await api.savePicks(change(latest));
          latest = state.picks;
          onSaved(state);
        } catch (e) {
          onError((e as Error).message);
        }
      });
      return queue;
    },
  };
}
