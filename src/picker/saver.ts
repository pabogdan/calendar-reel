/**
 * Saves picks one edit at a time, each applied to the latest saved picks, so quick clicks never undo each other. Keeps the
 * picks from before each edit, so edits can be undone and redone; undoing and redoing are saved through the same queue.
 */
import type { Picks } from "../shared/schema";

type Saved<S> = S & { picks: Picks };
export type History = { undo: number; redo: number };

/** Edits kept for undoing. */
const KEEP = 200;

export function createSaver<S>(
  api: { savePicks: (p: Picks) => Promise<Saved<S>> },
  initial: Picks,
  onSaved: (state: Saved<S>) => void,
  onError: (message: string) => void,
  onHistory: (h: History) => void = () => {},
) {
  let latest = initial;
  let queue: Promise<void> = Promise.resolve();
  const past: Picks[] = [];
  let future: Picks[] = [];
  const tell = () => onHistory({ undo: past.length, redo: future.length });

  /** Saves `next`; when it is saved, `after` keeps the picks it replaced. */
  const put = (next: (p: Picks) => Picks | undefined, after: (before: Picks) => void): Promise<void> => {
    queue = queue.then(async () => {
      const before = latest;
      const picks = next(before);
      if (!picks || JSON.stringify(picks) === JSON.stringify(before)) return;   // nothing changed: nothing to undo
      try {
        const state = await api.savePicks(picks);
        latest = state.picks;
        after(before);
        tell();
        onSaved(state);
      } catch (e) {
        onError((e as Error).message);
      }
    });
    return queue;
  };

  return {
    current: () => latest,
    /** Resets the starting point, e.g. after the state was loaded again. History is kept. */
    reset: (picks: Picks) => {
      latest = picks;
    },
    edit: (change: (p: Picks) => Picks) =>
      put(change, (before) => {
        past.push(before);
        if (past.length > KEEP) past.shift();
        future = [];
      }),
    // A step is taken off its list only once the picks it goes back (or forward) to are saved.
    undo: () => put(() => past.at(-1), (before) => (past.pop(), future.push(before))),
    redo: () => put(() => future.at(-1), (before) => (future.pop(), past.push(before))),
  };
}
