/** In and out points for a clip: two sliders, plus buttons that take the video's current position. */
import { useEffect, useRef, useState, type CSSProperties } from "react";

/** `style`: on the video, e.g. to turn footage stored the wrong way round. */
type Props = { src: string; poster?: string; duration: number; value: [number, number]; onChange: (v: [number, number]) => void; style?: CSSProperties };

export function Trimmer({ src, poster, duration, value, onChange, style }: Props) {
  const video = useRef<HTMLVideoElement>(null);
  const [draft, setDraft] = useState(value);
  // A phone clip's playable copy is made the first time it is played, which takes a few seconds: say so meanwhile.
  const [loaded, setLoaded] = useState<"waiting" | "ready" | "failed">("waiting");
  useEffect(() => setDraft(value), [value[0], value[1]]);

  const commit = (v: [number, number]) => {
    setDraft(v);
    onChange(v);
  };
  const at = () => Number((video.current?.currentTime ?? 0).toFixed(1));

  return (
    <div className="trim">
      <video
        ref={video}
        src={src}
        poster={poster}
        style={style}
        controls
        muted
        preload="metadata"
        onLoadedMetadata={() => setLoaded("ready")}
        onError={() => setLoaded("failed")}
        onTimeUpdate={(e) => {
          const v = e.currentTarget;
          if (v.currentTime >= draft[1]) v.currentTime = draft[0];
        }}
        onPlay={(e) => {
          const v = e.currentTarget;
          if (v.currentTime < draft[0] || v.currentTime >= draft[1]) v.currentTime = draft[0];
        }}
      />
      {loaded === "waiting" && <p className="muted">Getting this clip ready to play: a phone clip takes a few seconds the first time.</p>}
      {loaded === "failed" && <p className="muted">This clip could not be played. Is the disk with the original plugged in?</p>}
      <div className="row">
        <span>In {draft[0].toFixed(1)} s</span>
        <input type="range" min={0} max={duration} step={0.1} value={draft[0]}
          onChange={(e) => setDraft([Number(e.target.value), draft[1]])} onPointerUp={() => commit(draft)} onKeyUp={() => commit(draft)} />
        <button onClick={() => commit([at(), draft[1]])}>In here</button>
      </div>
      <div className="row">
        <span>Out {draft[1].toFixed(1)} s</span>
        <input type="range" min={0} max={duration} step={0.1} value={draft[1]}
          onChange={(e) => setDraft([draft[0], Number(e.target.value)])} onPointerUp={() => commit(draft)} onKeyUp={() => commit(draft)} />
        <button onClick={() => commit([draft[0], at()])}>Out here</button>
      </div>
    </div>
  );
}
