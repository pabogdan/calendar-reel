/** What plays inside one square: its items in turn, photos for a second, clips for up to three seconds. */
import type { CSSProperties } from "react";
import { Img, Loop, OffthreadVideo, Sequence, useVideoConfig } from "remotion";
import type { Box } from "../shared/camera";
import type { ItemRef } from "../shared/schema";
import type { ReelMedia } from "../server/state";
import { turnTransform, type Turn } from "../shared/rotation";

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

const percent = (n: number) => `${Number((n * 100).toFixed(4))}%`;
/**
 * The box is laid out this many times larger than its square and scaled back down. A clipping box's edges are rounded to
 * whole layout pixels, and the camera blows a square up about twenty times: rounded at the square's own size, an edge could
 * move by several screen pixels and let the square's colour show along the frame's edge.
 */
const STAGE = 20;

/** The blurred copy behind a letterboxed clip: its blur as a share of the box's width, and how bright it stays. */
const BACK = { blur: 0.04, brightness: 0.55 };
/** The blurred copy is this much larger than covering its box, so its soft edges fall outside the box. */
const BACK_SPARE = 1.15;

/** What boxed needs to know of the footage: `aspect`, its width / height upright; `turn`, the owner's turn of it. */
export type Shape = { aspect?: number; turn?: Turn };

/**
 * Styles for footage in a box inside its square (`box` from clipBox): `stage` fills the square, `frame` is the box on it,
 * `media` the footage in the box, `blur` a blurred copy behind it. The footage covers the box, except that a landscape
 * one (as it shows, after the owner's turn) shrinks with `letterbox` (0 to 1, see clipFill) until it fits across the box,
 * over the blurred copy: shown whole instead of a tall slice of its middle. Sizes are worked out from the shapes, so a
 * quarter-turned picture is sized with its sides the other way round and covers the box exactly once turned.
 */
export function boxed(box: Box, shape: Shape, letterbox = 0): { stage: CSSProperties; frame: CSSProperties; media: CSSProperties; blur?: CSSProperties } {
  const stage: CSSProperties = {
    position: "absolute", left: 0, top: 0, width: `${STAGE * 100}%`, height: `${STAGE * 100}%`, transform: `scale(${1 / STAGE})`, transformOrigin: "0 0",
  };
  const frame: CSSProperties = {
    position: "absolute", left: percent(box.left), top: percent(box.top), width: percent(box.width), height: percent(box.height),
    overflow: "hidden", containerType: "size",
  };
  const quarter = shape.turn === 90 || shape.turn === 270;
  // An unknown shape is taken as square: object-fit still fills the element with the picture, cropped.
  const upright = shape.aspect && shape.aspect > 0 ? shape.aspect : 1;
  const shown = quarter ? 1 / upright : upright;
  const b = box.width > 0 && box.height > 0 ? box.width / box.height : 1;
  /** The footage `w` box widths wide on screen, centred. */
  const sized = (w: number): CSSProperties => {
    const h = (w * b) / shown;   // its height on screen, in box heights
    return {
      position: "absolute", left: "50%", top: "50%", objectFit: "cover",
      // Before a quarter turn its sides are the other way round.
      width: percent(quarter ? h / b : w), height: percent(quarter ? w * b : h),
      transform: `translate(-50%, -50%)${shape.turn ? ` rotate(${shape.turn}deg)` : ""}`,
    };
  };
  const covering = Math.max(1, shown / b);
  const t = shown > 1 ? Math.min(1, Math.max(0, letterbox)) : 0;
  const media = sized(covering + (Math.min(1, shown / b) - covering) * t);
  if (t === 0) return { stage, frame, media };
  const blur = { ...sized(covering * BACK_SPARE), filter: `blur(${BACK.blur * 100}cqw) brightness(${BACK.brightness})` };
  return { stage, frame, media, blur };
}

/**
 * A clip at full quality in its square: the opening, or a dive's. It covers `box` (see clipBox: the whole square from
 * afar, the screen when the camera is all the way in). It starts `lead` seconds before its in point, so it reaches the in
 * point as the camera arrives, and loops if it runs out before the shot does. With `volume`, its own sound plays that
 * loud (0 to 1, set frame by frame); without, it is silent. `letterbox` (clipFill): how far a landscape clip has shrunk to
 * show whole over a blurred copy of itself, which is always silent.
 */
export function ClipMedia({ item, media, box, letterbox = 0, lead = 0, volume }: { item: ItemRef; media: Record<string, ReelMedia>; box: Box; letterbox?: number; lead?: number; volume?: number }) {
  const { fps } = useVideoConfig();
  const m = media[item.media];
  if (!m) return null;
  const { stage, frame, media: fit, blur } = boxed(box, m, letterbox);
  if (m.type === "photo") {
    const src = m.large ?? m.thumb;
    return <div style={stage}><div style={frame}>{blur && <Img src={src} style={blur} />}<Img src={src} style={fit} /></div></div>;
  }
  const start = Math.max(0, (item.in ?? 0) - lead);
  const length = Math.max(fps, Math.round(((item.out ?? m.duration ?? 4) - start) * fps));
  // The full-size copy covers one window of the clip; another window of the same clip plays from the smaller copy.
  const hq = m.hq && start >= (m.hqStart ?? 0) - 0.05 && (m.hqEnd === undefined || start < m.hqEnd) ? m.hq : undefined;
  const src = hq ?? m.large ?? m.small!;
  const trim = Math.round((start - (hq ? m.hqStart ?? 0 : 0)) * fps);
  return (
    <div style={stage}>
      <div style={frame}>
        <Loop durationInFrames={length} layout="none">
          {blur && <OffthreadVideo src={src} trimBefore={trim} muted style={blur} />}
          <OffthreadVideo src={src} trimBefore={trim} muted={volume === undefined} volume={volume ?? 0} style={fit} />
        </Loop>
      </div>
    </div>
  );
}
