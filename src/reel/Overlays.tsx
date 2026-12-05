/** Text on top of the grid: event captions during the fly-over, the year's counts beside the final strip. */
import { interpolate, useVideoConfig } from "remotion";
import { SAFE } from "../shared/camera";
import { FLAG_FONT } from "../shared/flags";
import type { Caption as CaptionT, Shot } from "../shared/storyboard";

// The flag font only covers flag letters, so everything else is drawn in the usual fonts.
const FONT = `"${FLAG_FONT}", "Segoe UI", "Helvetica Neue", Arial, "Segoe UI Emoji", sans-serif`;
const SHADOW = "0 2px 18px rgba(0,0,0,.85)";

/** Names sit this far from the screen edge, and wrap within this share of the width. */
export const CAPTION_EDGE = 36;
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

/** Behind each name: dark enough to read white over any footage, light enough to keep the calendar in view. */
const BACKING = "rgba(12, 12, 12, 0.62)";

/**
 * Event names during the fly-over: each at the left or right edge of the screen, level with its week (`place` gives
 * the week's height on screen at this frame), wrapping towards the middle. Each sits on a dark backing, so it reads over
 * squares, trip outlines and month labels alike, with a stripe in its kind's colour (`colours`) on the outer edge.
 */
export function Caption({ captions, frame, place, colours = {} }: {
  captions: CaptionT[]; frame: number; place: (row: number) => { y: number }; colours?: Record<string, string>;
}) {
  const { fps } = useVideoConfig();
  return (
    <>
      {captions.filter((c) => frame >= c.start && frame < c.start + c.frames).map((c) => {
        const opacity = captionOpacity(frame - c.start, c.frames, fps);
        const stripe = `8px solid ${colours[c.kind] ?? "#888"}`;
        const side = c.side === "left"
          ? { left: CAPTION_EDGE, textAlign: "left" as const, borderLeft: stripe }
          : { right: CAPTION_EDGE, textAlign: "right" as const, borderRight: stripe };
        return (
          <div key={`${c.start}:${c.text}`} style={{ position: "absolute", top: place(c.row).y, transform: "translateY(-50%)",
            maxWidth: `${CAPTION_MAX_WIDTH * 100}%`, ...side, opacity, color: "#fff", fontFamily: FONT, fontSize: 46, fontWeight: 800, lineHeight: 1.08,
            background: BACKING, padding: "8px 18px 10px", borderRadius: 14, boxShadow: "0 4px 24px rgba(0,0,0,.45)",
            textShadow: "0 1px 4px rgba(0,0,0,.6)" }}>
            {c.text}
          </div>
        );
      })}
    </>
  );
}

/**
 * The event's name while a dive's clip fills the screen: centred above the bottom safe area, in as the camera arrives and
 * out as it leaves.
 */
export function DiveTitle({ text, local, shot }: { text: string; local: number; shot: Shot }) {
  const [arrive, leave] = [shot.keys[1].frame, shot.keys[2].frame];
  const opacity = interpolate(local, [arrive * 0.6, arrive, leave, leave + (shot.frames - leave) * 0.4], [0, 1, 1, 0],
    { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  return (
    <div style={{ position: "absolute", left: 80, right: 80, bottom: SAFE.bottom + 40, textAlign: "center", opacity, color: "#fff",
      fontFamily: FONT, fontSize: 64, fontWeight: 800, lineHeight: 1.08, textShadow: SHADOW }}>
      {text}
    </div>
  );
}

/** The closing's lines come in one after another, this many frames apart, after the year. */
const LINE_STAGGER = 5;

/** The counts end this far left of the strip, clear of its month labels, and start this far from the frame's edge. */
const CLOSING_GAP = 90;
const CLOSING_EDGE = 50;

/** The year big, then each count: its number bold and its words lighter. */
export function Closing({ text, title, local, stripLeft }: { text: string; title?: string; local: number; stripLeft: number }) {
  const [year, ...lines] = text.split(" · ");
  const appear = (n: number) => interpolate(local, [10 + n * LINE_STAGGER, 28 + n * LINE_STAGGER], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const width = stripLeft - CLOSING_GAP - CLOSING_EDGE;
  return (
    <div style={{ position: "absolute", left: CLOSING_EDGE, width, top: SAFE.top, bottom: SAFE.bottom, display: "flex", flexDirection: "column",
      justifyContent: "center", alignItems: "flex-end", textAlign: "right", color: "#f0efec", fontFamily: FONT, textShadow: SHADOW }}>
      {title && <div style={{ fontSize: 34, fontWeight: 600, color: "#c3c2b7", marginBottom: 8, opacity: appear(0) }}>{title}</div>}
      <div style={{ fontSize: 120, fontWeight: 800, lineHeight: 1, opacity: appear(0) }}>{year}</div>
      {lines.map((l, i) => {
        const count = /^([\d,.]+) (.+)$/.exec(l);
        const flags = /^[\u{1F1E6}-\u{1F1FF}]+$/u.test(l);
        return (
          <div key={l} style={{ fontSize: 36, lineHeight: 1.15, marginTop: 10, opacity: appear(i + 1), letterSpacing: flags ? 4 : undefined }}>
            {count ? (
              <>
                <span style={{ fontWeight: 800 }}>{count[1]}</span> <span style={{ fontWeight: 600, color: "#c3c2b7" }}>{count[2]}</span>
              </>
            ) : (
              <span style={{ fontWeight: 600 }}>{l}</span>
            )}
          </div>
        );
      })}
    </div>
  );
}
