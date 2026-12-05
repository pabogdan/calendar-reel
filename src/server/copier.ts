/**
 * Makes videos' playable copies when they are needed, the most urgent first: a clip the picker is waiting to play, then
 * the clips of a render, then those of the event open in the picker, then (when nothing else is going on and no import
 * is running) the rest of the reel's clips, so they are ready before they are asked for.
 */
import type { MediaItem } from "../shared/schema";

export const URGENCY = { now: 0, render: 1, soon: 2, later: 3 } as const;
export type Urgency = (typeof URGENCY)[keyof typeof URGENCY];

type Job = { item: MediaItem; urgency: Urgency; done: Promise<boolean>; resolve: (ok: boolean) => void };

export type CopierOptions = {
  /** Makes the copies; throws when it cannot. */
  make: (item: MediaItem) => Promise<void>;
  /** True when the item's copies are on disk. */
  ready: (item: MediaItem) => boolean;
  /** True when background work may run (no import reading the same disk). */
  idle?: () => boolean;
  /** Copies made at once for anything but background work. */
  width?: number;
  /** How often background work checks whether it may start, in ms. */
  recheckMs?: number;
};

export function createCopier(opts: CopierOptions) {
  const width = opts.width ?? 2;
  const queue: Job[] = [];
  const running = new Map<string, Job>();
  let timer: ReturnType<typeof setTimeout> | undefined;

  const take = (i: number) => queue.splice(i, 1)[0];
  const start = (job: Job) => {
    running.set(job.item.id, job);
    opts.make(job.item).then(() => true, () => false).then((ok) => {
      running.delete(job.item.id);
      job.resolve(ok);
      pump();
    });
  };
  function pump() {
    queue.sort((a, b) => a.urgency - b.urgency);
    const busy = () => [...running.values()].filter((j) => j.urgency < URGENCY.later).length;
    while (queue.length && queue[0].urgency < URGENCY.later && busy() < width) start(take(0));
    // Background work one at a time, only when nothing else is running.
    if (queue.length && running.size === 0) {
      if (opts.idle?.() ?? true) start(take(0));
      else if (!timer) timer = setTimeout(() => ((timer = undefined), pump()), opts.recheckMs ?? 30_000);
    }
  }

  /** The item's copies, made with this urgency unless they are on disk; true when they are ready. */
  function want(item: MediaItem, urgency: Urgency): Promise<boolean> {
    const run = running.get(item.id);
    if (run) return run.done;
    if (opts.ready(item)) return Promise.resolve(true);
    const queued = queue.find((j) => j.item.id === item.id);
    if (queued) {
      queued.urgency = Math.min(queued.urgency, urgency) as Urgency;
      pump();
      return queued.done;
    }
    let resolve!: (ok: boolean) => void;
    const done = new Promise<boolean>((r) => (resolve = r));
    queue.push({ item, urgency, done, resolve });
    pump();
    return done;
  }

  /**
   * What the picker shows now, in order: replaces the previous call's clips that have not started, since the picker has
   * moved on from them.
   */
  function soon(items: MediaItem[]) {
    for (let i = queue.length - 1; i >= 0; i--) if (queue[i].urgency === URGENCY.soon) take(i).resolve(false);
    for (const item of items) void want(item, URGENCY.soon);
  }

  /** Clips to have ready some time: made one at a time when nothing else is going on. */
  function later(items: MediaItem[]) {
    for (const item of items) void want(item, URGENCY.later);
  }

  const pending = () => queue.length + running.size;
  return { want, soon, later, pending };
}

export type Copier = ReturnType<typeof createCopier>;
