/** The Remotion composition. Its length and size come from the data the local server builds. */
import { Composition } from "remotion";
import type { ReelData } from "../server/state";
import { Reel, type ReelProps } from "./Reel";

export const Root = () => (
  <Composition
    id="Reel"
    component={Reel}
    width={1080}
    height={1920}
    fps={30}
    durationInFrames={1050}
    defaultProps={{ dataUrl: "http://127.0.0.1:5170/api/reel" } as ReelProps}
    calculateMetadata={async ({ props }) => {
      const res = await fetch(props.dataUrl);
      if (!res.ok) throw new Error(`Could not load reel data from ${props.dataUrl}: ${res.status}. Is the picker server running?`);
      const data = (await res.json()) as ReelData;
      const { width, height, fps } = data.config.output;
      return { durationInFrames: data.storyboard.totalFrames, fps, width, height, props: { ...props, data } };
    }}
  />
);
