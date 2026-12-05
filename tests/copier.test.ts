import { expect, test } from "vitest";
import { createCopier, URGENCY } from "../src/server/copier";
import type { MediaItem } from "../src/shared/schema";
import { media } from "./helpers";

const clip = () => media("2026-03-13T21:00:00+01:00", { type: "video", duration: 4 });
const tick = () => new Promise((r) => setTimeout(r, 0));

/** A copier whose copies finish only when the test says so. */
function fake(opts: { width?: number; idle?: () => boolean } = {}) {
  const started: string[] = [];
  const finish = new Map<string, (ok: boolean) => void>();
  const made = new Set<string>();
  const copier = createCopier({
    ...opts,
    recheckMs: 5,
    ready: (m) => made.has(m.id),
    make: (m: MediaItem) => {
      started.push(m.id);
      return new Promise<void>((resolve, reject) => finish.set(m.id, (ok) => (ok ? (made.add(m.id), resolve()) : reject(new Error("no")))));
    },
  });
  return { copier, started, finish: (m: MediaItem, ok = true) => finish.get(m.id)!(ok) };
}

test("a clip asked for twice is made once, and both askers hear when it is ready", async () => {
  const { copier, started, finish } = fake();
  const a = clip();
  const first = copier.want(a, URGENCY.now);
  const second = copier.want(a, URGENCY.now);
  finish(a);
  expect(await first).toBe(true);
  expect(await second).toBe(true);
  expect(started).toEqual([a.id]);
  expect(await copier.want(a, URGENCY.now)).toBe(true);   // on disk now: nothing made
  expect(started).toEqual([a.id]);
});

test("the clip the picker waits for jumps the queue", async () => {
  const { copier, started, finish } = fake({ width: 1 });
  const [a, b, c] = [clip(), clip(), clip()];
  void copier.want(a, URGENCY.render);
  void copier.want(b, URGENCY.render);
  const waited = copier.want(c, URGENCY.now);
  finish(a);
  await tick();
  expect(started).toEqual([a.id, c.id]);
  finish(c);
  expect(await waited).toBe(true);
});

test("what the picker showed before is dropped when it shows something else, unless it has started", async () => {
  const { copier, started } = fake({ width: 1 });
  const [a, b, c] = [clip(), clip(), clip()];
  copier.soon([a, b]);
  const dropped = copier.want(b, URGENCY.soon);
  copier.soon([c]);
  expect(await dropped).toBe(false);
  expect(started).toEqual([a.id]);
  expect(copier.pending()).toBe(2);   // a running, c waiting
});

test("background copies run one at a time, only when nothing else runs and no import is reading", async () => {
  let importing = true;
  const { copier, started, finish } = fake({ idle: () => !importing });
  const [a, b, c] = [clip(), clip(), clip()];
  copier.later([a, b]);
  await tick();
  expect(started).toEqual([]);
  importing = false;
  await new Promise((r) => setTimeout(r, 20));
  expect(started).toEqual([a.id]);
  void copier.want(c, URGENCY.now);   // asked for: starts beside the background one
  expect(started).toEqual([a.id, c.id]);
  finish(a);
  await tick();
  expect(started).toEqual([a.id, c.id]);   // b waits until c is done too
  finish(c);
  await tick();
  expect(started).toEqual([a.id, c.id, b.id]);
});

test("a copy that fails says so, and the next ask tries again", async () => {
  const { copier, started, finish } = fake();
  const a = clip();
  const first = copier.want(a, URGENCY.now);
  finish(a, false);
  expect(await first).toBe(false);
  void copier.want(a, URGENCY.now);
  expect(started).toEqual([a.id, a.id]);
});
