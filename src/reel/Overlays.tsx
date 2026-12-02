/** Text on top of the grid: event captions during the fly-over, the year's counts beside the final strip. */
import { interpolate, useVideoConfig } from "remotion";
import { SAFE } from "../shared/camera";
import type { Caption as CaptionT } from "../shared/storyboard";

const FONT = '"Segoe UI", "Helvetica Neue", Arial, sans-serif';
const SHADOW = "0 2px 18px rgba(0,0,0,.85)";

/** Names sit this far from the screen edge, and wrap within this share of the width. */
export const CAPTION_EDGE = 48;
export const CAPTION_MAX_WIDTH = 0.45;
const FADE_IN = 0.9;
const FADE_OUT = 0.7;

/** How visible a name is `local` frames into its `frames`; on a short name both fades shrink to fit inside it. */
export function captionOpacity(local: number, frames: number, fps: number): number {
  const inF = FADE_IN * fps;
  const outF = FADE_OUT * fps;
  const k = Math.min(1, (frames - 1) / (inF + outF));
  return interpolate(local, [0, inF * k, frames - outF * k, frames], [0, 1, 1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
}

/**
 * Event names during the fly-over: each at the left or right edge of the screen, level with its week (`place` gives
 * the week's height on screen at this frame), wrapping towards the middle.
 */
export function Caption({ captions, frame, place }: { captions: CaptionT[]; frame: number; place: (row: number) => { y: number } }) {
  const { fps } = useVideoConfig();
  return (
    <>
      {captions.filter((c) => frame >= c.start && frame < c.start + c.frames).map((c) => {
        const opacity = captionOpacity(frame - c.start, c.frames, fps);
        const side = c.side === "left" ? { left: CAPTION_EDGE, textAlign: "left" as const } : { right: CAPTION_EDGE, textAlign: "right" as const };
        return (
          <div key={`${c.start}:${c.text}`} style={{ position: "absolute", top: place(c.row).y, transform: "translateY(-50%)",
            maxWidth: `${CAPTION_MAX_WIDTH * 100}%`, ...side, opacity, color: "#fff", fontFamily: FONT, fontSize: 46, fontWeight: 800, lineHeight: 1.08,
            textShadow: SHADOW }}>
            {c.text}
          </div>
        );
      })}
    </>
  );
}

export function Closing({ text, title, local, stripWidth }: { text: string; title?: string; local: number; stripWidth: number }) {
  const [year, ...lines] = text.split(" · ");
  const opacity = interpolate(local, [10, 30], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const width = (1080 - stripWidth) / 2 - 70;
  return (
    <div style={{ position: "absolute", left: 40, width, top: SAFE.top, bottom: SAFE.bottom, display: "flex", flexDirection: "column",
      justifyContent: "center", alignItems: "flex-end", textAlign: "right", opacity, color: "#f0efec", fontFamily: FONT, textShadow: SHADOW }}>
      {title && <div style={{ fontSize: 34, fontWeight: 600, color: "#c3c2b7", marginBottom: 8 }}>{title}</div>}
      <div style={{ fontSize: 120, fontWeight: 800, lineHeight: 1 }}>{year}</div>
      {lines.map((l) => (
        <div key={l} style={{ fontSize: 40, fontWeight: 600, marginTop: 14 }}>{l}</div>
      ))}
    </div>
  );
}
