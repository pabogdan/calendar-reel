/** The background video: flat behind everything, filling the screen, looped, as strong as the owner chose. */
import { AbsoluteFill, Img, Loop, OffthreadVideo, useCurrentFrame, useVideoConfig } from "remotion";
import type { ReelBackdrop } from "../server/state";

const FILL = { width: "100%", height: "100%", objectFit: "cover" } as const;

export function Backdrop({ url, duration, strength, frames }: ReelBackdrop) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  return (
    <AbsoluteFill style={{ opacity: strength }}>
      {frames ? (
        // The loop's frames as pictures, made before the render: nothing to seek or decode while rendering.
        <Img src={`${frames.url}${String((frame % frames.count) + 1).padStart(4, "0")}.jpg`} style={FILL} />
      ) : (
        // Whole frames only: a loop asking for a frame past the file's end would show nothing there.
        <Loop durationInFrames={Math.max(1, Math.floor(duration * fps))} layout="none">
          <OffthreadVideo src={url} muted style={FILL} />
        </Loop>
      )}
    </AbsoluteFill>
  );
}
