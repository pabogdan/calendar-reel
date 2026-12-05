/** How far `npm run ingest` is, under the header: a bar while it runs, a line when it stopped or just finished. */
import { useEffect, useRef, useState } from "react";
import { describe, fraction, running, timeLeft, whereAt, type IngestProgress } from "../shared/ingestProgress";
import type { Api } from "./api";
import { Progress } from "./Progress";

const CHECK_EVERY_MS = 2000;
/** A finished import is mentioned for this long. */
const RECENT_MS = 10 * 60_000;

/** `onNewFootage`: loads the picker's state again, so footage read so far shows up. */
export function ImportBar({ api, onNewFootage }: { api: Api; onNewFootage: () => void }) {
  const [info, setInfo] = useState<{ progress?: IngestProgress; stale?: boolean }>({});
  const was = useRef<IngestProgress | undefined>(undefined);
  const reload = useRef(onNewFootage);
  reload.current = onNewFootage;

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const check = () =>
      api.getIngest().then((next) => {
        const before = was.current;
        was.current = next.progress;
        if (before && running(before) && next.progress && !running(next.progress)) reload.current();
        setInfo(next);
      }, () => {}).finally(() => (timer = setTimeout(check, CHECK_EVERY_MS)));
    void check();
    return () => clearTimeout(timer);
  }, [api]);

  const p = info.progress;
  if (!p) return null;
  const now = Date.now();
  const carryOn = "Run npm run ingest to carry on: it skips what it has read.";
  if (info.stale) return <p className="notice import-bar">The import stopped while {whereAt(p, p.phase as IngestProgress["stoppedIn"])} without finishing. {carryOn}</p>;
  if (p.phase === "stopped") return <p className="notice import-bar">{describe(p, now)}. {carryOn}</p>;
  if (p.phase === "finished") {
    return now - Date.parse(p.updatedAt) < RECENT_MS ? <p className="notice import-bar">{describe(p, now)}.</p> : null;
  }
  const n = (x: number) => x.toLocaleString("en-US");
  const counts = `${n(p.added)} added, ${n(p.otherYear)} from other years`;
  const label = p.phase === "looking" ? `Import: looking through the folders (${n(p.found)} found)`
    : p.phase === "checking" ? "Import: checking the year of each new file"
    : "Import: making thumbnails for this year's files";
  return (
    <div className="import-bar">
      <Progress
        label={label}
        progress={p.phase === "looking" ? undefined : { done: p.done, total: p.total }}
        share={p.phase === "looking" ? undefined : fraction(p)}
        note={p.phase === "looking" ? undefined : [counts, timeLeft(p, now)].filter(Boolean).join(" · ")}
      />
      {p.phase === "copying" && p.added > 0 && <button onClick={() => reload.current()}>Show the footage added so far</button>}
    </div>
  );
}
