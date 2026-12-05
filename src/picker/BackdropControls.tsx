/** The background video: make one from a built-in pattern or the owner's clip, see it loop, set how strongly it shows. */
import { useState } from "react";
import type { State } from "../server/state";
import { chooseBackdrop, removeBackdrop, setBackdropLook } from "../shared/picksOps";
import type { BackdropSource, Picks } from "../shared/schema";
import type { Api } from "./api";

const STYLE_NAMES = { swirl: "colour swirl", hilbert: "Hilbert curve" } as const;
export const STRENGTHS: [string, number][] = [["Faint", 0.25], ["Medium", 0.45], ["Strong", 0.7], ["Full", 1]];
const newSeed = () => Math.floor(Math.random() * 1e6);

type Props = { state: State; api: Api; save: (change: (p: Picks) => Picks) => void };

export function describeBackdrop(from: BackdropSource): string {
  return "clip" in from ? `Your video, ${from.clip}` : `A ${STYLE_NAMES[from.style]} (no. ${from.seed})`;
}

export function BackdropControls({ state, api, save }: Props) {
  const b = state.picks.backdrop;
  const [busy, setBusy] = useState<string>();
  const [error, setError] = useState<string>();
  const [clip, setClip] = useState("");
  const make = (from: BackdropSource, doing: string) => {
    setBusy(doing);
    setError(undefined);
    api.makeBackdrop(from)
      .then((made) => save((p) => chooseBackdrop(p, made, made.from)), (e: Error) => setError(e.message))
      .finally(() => setBusy(undefined));
  };
  const pattern = (style: keyof typeof STYLE_NAMES) => make({ style, seed: newSeed() }, `Making a ${STYLE_NAMES[style]}, about ten seconds...`);
  const useClip = () => {
    const path = clip.trim().replace(/^"|"$/g, "");
    if (path) make({ clip: path }, "Making a loop of your video...");
  };
  const strengths = b && !STRENGTHS.some(([, v]) => v === b.strength) ? [...STRENGTHS, [`${Math.round(b.strength * 100)}%`, b.strength] as [string, number]] : STRENGTHS;

  return (
    <>
      {!b ? (
        <p className="sub">Plain dark behind the calendar. A video here plays behind the whole reel and shows through the empty squares.</p>
      ) : (
        <div className="backdrop">
          <div className="backdrop-preview">
            <video src={api.backdropUrl(b.file)} autoPlay loop muted playsInline style={{ opacity: b.strength }} />
          </div>
          <div>
            <p className="sub">{describeBackdrop(b.from)}, playing behind the reel in a {Math.round(b.duration)}-second loop.</p>
            <div className="row-controls">
              <label>
                Strength{" "}
                <select value={String(b.strength)} onChange={(e) => {
                  const strength = Number(e.target.value);
                  save((p) => setBackdropLook(p, { strength }));
                }}>
                  {strengths.map(([name, v]) => <option key={v} value={String(v)}>{name}</option>)}
                </select>
              </label>
            </div>
            <label className="row-controls">
              <input type="checkbox" checked={b.bed} onChange={(e) => {
                const bed = e.target.checked;
                save((p) => setBackdropLook(p, { bed }));
              }} />
              Lay the footage stills over it
            </label>
            <div className="row-controls">
              {"style" in b.from && <button disabled={!!busy} onClick={() => "style" in b.from && pattern(b.from.style)}>Another one</button>}
              <button disabled={!!busy} onClick={() => save(removeBackdrop)}>Remove</button>
            </div>
          </div>
        </div>
      )}
      <div className="row-controls">
        <button disabled={!!busy} onClick={() => pattern("swirl")}>Make a colour swirl</button>
        <button disabled={!!busy} onClick={() => pattern("hilbert")}>Make a Hilbert curve</button>
      </div>
      <div className="row-controls">
        <input className="grow" placeholder="Or paste a video's path, e.g. D:\Videos\Sea.mp4" value={clip}
          onChange={(e) => setClip(e.target.value)} onKeyDown={(e) => e.key === "Enter" && !busy && useClip()} />
        <button disabled={!!busy} onClick={useClip}>Use this video</button>
      </div>
      {busy && <p className="muted">{busy}</p>}
      {error && <p className="error">{error}</p>}
    </>
  );
}
