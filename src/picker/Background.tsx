/**
 * What is behind the calendar: the background video, and the footage bed's folders (add or remove them, see what each
 * holds, and shuffle which stills the bed shows).
 */
import { useState } from "react";
import type { State } from "../server/state";
import { bedFootage, type BedReach } from "../shared/bed";
import { bedPool, inFolder } from "../shared/bedPool";
import { addBedFolder, removeBedFolder, setBedReach, shuffleBed } from "../shared/picksOps";
import type { Picks } from "../shared/schema";
import type { Api } from "./api";
import { BackdropControls } from "./BackdropControls";
import { Progress } from "./Progress";

/** `progress`: while scanning, photos and videos looked at of all those in the folders. */
export type BedStatus = { missing: string[]; scanning: boolean; progress?: { done: number; total: number } };
type Props = { state: State; api: Api; save: (change: (p: Picks) => Picks) => void; status: BedStatus };

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

export function Background({ state, api, save, status }: Props) {
  const [path, setPath] = useState("");
  const bed = state.picks.bed ?? { folders: [], seed: 0, reach: "week" as const };
  const reach: BedReach = bed.reach ?? "week";
  const pool = bedPool(state);
  const add = () => {
    const folder = path.trim().replace(/^"|"$/g, "");
    if (folder) save((p) => addBedFolder(p, folder));
    setPath("");
  };
  const rows = state.cells.length ? Math.max(...state.cells.map((c) => c.row)) + 1 : 0;
  const table = pool.length ? bedFootage(pool, state.cells, bed.seed, reach) : [];
  const sample = [0.1, 0.35, 0.6, 0.85].map((f) => table[Math.floor(f * rows)]?.slice(0, 6) ?? []);

  return (
    <div className="panel">
      <h2>Background</h2>
      <h3>Video</h3>
      <BackdropControls state={state} api={api} save={save} />
      <h3>Footage stills</h3>
      {state.picks.backdrop && !state.picks.backdrop.bed && (
        <p className="sub">Not shown while the background video plays; tick "Lay the footage stills over it" to show them.</p>
      )}
      {bed.folders.length === 0 ? (
        <p className="sub">The background uses footage from around each week. Add folders to choose what it shows.</p>
      ) : pool.length === 0 ? (
        <p className="sub">Nothing from this year in these folders yet, so the background uses footage from around each week.</p>
      ) : (
        <p className="sub">The background shows this year's footage from these folders, at most two shots of a day per week before more.</p>
      )}
      {bed.folders.map((folder) => {
        const items = state.bed.filter((b) => inFolder(folder, b.path));
        const photos = items.filter((b) => b.type === "photo").length;
        const thisYear = items.filter((b) => !b.day || b.day.startsWith(String(state.config.year))).length;
        return (
          <div key={folder} className="folder-row">
            <span className="path">{folder}</span>
            <span className="muted">
              {status.missing.includes(folder) ? "not found" : `${plural(photos, "photo")}, ${plural(items.length - photos, "video")}, ${thisYear} from this year`}
            </span>
            <button onClick={() => save((p) => removeBedFolder(p, folder))}>Remove</button>
          </div>
        );
      })}
      {status.scanning && <Progress label="Reading stills" progress={status.progress} />}
      <div className="row-controls">
        <input className="grow" placeholder="Paste a folder's path, e.g. D:\Photos\City walks" value={path}
          onChange={(e) => setPath(e.target.value)} onKeyDown={(e) => e.key === "Enter" && add()} />
        <button onClick={add}>Add folder</button>
        {pool.length > 0 && <button onClick={() => save((p) => shuffleBed(p, Math.floor(Math.random() * 1e9)))}>Shuffle</button>}
        {pool.length > 0 && (
          <label>
            Each week's stills from{" "}
            <select value={reach} onChange={(e) => {
              const next = e.target.value as BedReach;
              save((p) => setBedReach(p, next));
            }}>
              <option value="week">around that week</option>
              <option value="season">six weeks either side</option>
              <option value="year">any time of the year</option>
            </select>
          </label>
        )}
      </div>
      {pool.length > 0 && (
        <div className="bed-sample">
          {sample.map((ids, n) => (
            <div key={n} className="bed-row">
              {ids.map((id) => <img key={id} src={api.bedUrl(id)} alt="" loading="lazy" />)}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
