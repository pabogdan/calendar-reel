/** What plays inside one square: its items in turn, photos for a second, clips for up to three seconds. */
import { Img, Loop, OffthreadVideo, Sequence, useVideoConfig } from "remotion";
import type { ItemRef } from "../shared/schema";
import type { ReelMedia } from "../server/state";
import { turnTransform } from "../shared/rotation";

const COVER = { width: "100%", height: "100%", objectFit: "cover", display: "block" } as const;   // block: an inline picture leaves a gap under it, which a turn moves to its side
/** Fills the square, turned the way the owner set it (a quarter turn fits a square exactly). */
const cover = (m: ReelMedia) => (m.turn ? { ...COVER, transform: turnTransform(m.turn) } : COVER);
const PHOTO_SECONDS = 1;
const MAX_CLIP_SECONDS = 3;

type Segment = { ref: ItemRef; m: ReelMedia; frames: number };

export function playlist(items: ItemRef[], media: Record<string, ReelMedia>, fps: number): Segment[] {
  return items.flatMap((ref) => {
    const m = media[ref.media];
    if (!m) return [];
    const seconds = m.type === "photo" ? PHOTO_SECONDS
      : Math.min(MAX_CLIP_SECONDS, (ref.out ?? m.duration ?? MAX_CLIP_SECONDS) - (ref.in ?? 0));
    return [{ ref, m, frames: Math.max(Math.round(fps / 2), Math.round(seconds * fps)) }];
  });
}

/** A stable offset per square, so neighbouring squares do not all change at the same moment. */
const seedOf = (text: string) => [...text].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) >>> 0, 7);

export function SquareMedia({ items, media, frame, seed }: { items: ItemRef[]; media: Record<string, ReelMedia>; frame: number; seed: string }) {
  const { fps } = useVideoConfig();
  const list = playlist(items, media, fps);
  if (!list.length) return null;
  const total = list.reduce((n, s) => n + s.frames, 0);
  let pos = (frame + (seedOf(seed) % total)) % total;
  const seg = list.find((s) => (pos < s.frames ? true : ((pos -= s.frames), false)))!;
  if (seg.m.type === "photo" || !seg.m.small) return <Img src={seg.m.thumb} style={cover(seg.m)} />;
  return (
    <Sequence from={frame - pos} durationInFrames={seg.frames} layout="none">
      <OffthreadVideo src={seg.m.small} trimBefore={Math.round((seg.ref.in ?? 0) * fps)} muted style={cover(seg.m)} />
    </Sequence>
  );
}

/**
 * A clip at full quality filling its square: the opening, or a dive's. It starts `lead` seconds before its in point, so
 * it reaches the in point as the camera arrives, and loops if it runs out before the shot does. With `volume`, its own
 * sound plays that loud (0 to 1, set frame by frame); without, it is silent.
 */
export function ClipMedia({ item, media, lead = 0, volume }: { item: ItemRef; media: Record<string, ReelMedia>; lead?: number; volume?: number }) {
  const { fps } = useVideoConfig();
  const m = media[item.media];
  if (!m) return null;
  if (m.type === "photo") return <Img src={m.large ?? m.thumb} style={cover(m)} />;
  const start = Math.max(0, (item.in ?? 0) - lead);
  const length = Math.max(fps, Math.round(((item.out ?? m.duration ?? 4) - start) * fps));
  // The full-size copy covers one window of the clip; another window of the same clip plays from the smaller copy.
  const hq = m.hq && start >= (m.hqStart ?? 0) - 0.05 && (m.hqEnd === undefined || start < m.hqEnd) ? m.hq : undefined;
  return (
    <Loop durationInFrames={length} layout="none">
      <OffthreadVideo src={hq ?? m.large ?? m.small!} trimBefore={Math.round((start - (hq ? m.hqStart ?? 0 : 0)) * fps)}
        muted={volume === undefined} volume={volume ?? 0} style={cover(m)} />
    </Loop>
  );
}
