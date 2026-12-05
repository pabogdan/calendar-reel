/** The background video: flat behind everything, filling the screen, looped, as strong as the owner chose. */
import { AbsoluteFill, Loop, OffthreadVideo, useVideoConfig } from "remotion";
import type { ReelBackdrop } from "../server/state";

export function Backdrop({ url, duration, strength }: ReelBackdrop) {
  const { fps } = useVideoConfig();
  // Whole frames only: a loop asking for a frame past the file's end would show nothing there.
  const frames = Math.max(1, Math.floor(duration * fps));
  return (
    <AbsoluteFill style={{ opacity: strength }}>
      <Loop durationInFrames={frames} layout="none">
        <OffthreadVideo src={url} muted style={{ width: "100%", height: "100%", objectFit: "cover" }} />
      </Loop>
    </AbsoluteFill>
  );
}
