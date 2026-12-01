/** Text on top of the grid: event captions during the fly-over, the year's counts beside the final strip. */
import { interpolate } from "remotion";
import { SAFE } from "../shared/camera";
import type { Caption as CaptionT } from "../shared/storyboard";

const FONT = '"Segoe UI", "Helvetica Neue", Arial, sans-serif';
const SHADOW = "0 2px 18px rgba(0,0,0,.85)";

export function Caption({ captions, frame }: { captions: CaptionT[]; frame: number }) {
  const c = captions.find((c) => frame >= c.start && frame < c.start + c.frames);
  if (!c) return null;
  const local = frame - c.start;
  const opacity = interpolate(local, [0, 5, c.frames - 5, c.frames], [0, 1, 1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  return (
    <div style={{ position: "absolute", left: 60, right: 60, bottom: SAFE.bottom + 40, textAlign: "center", opacity,
      color: "#fff", fontFamily: FONT, fontSize: 64, fontWeight: 800, lineHeight: 1.1, textShadow: SHADOW }}>
      {c.text}
    </div>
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
