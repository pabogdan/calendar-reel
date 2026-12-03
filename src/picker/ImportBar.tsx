/** How far `npm run ingest` is, under the header: a bar while it runs, a line when it stopped or just finished. */
import { useEffect, useRef, useState } from "react";
import { describe, timeLeft, type IngestProgress } from "../shared/ingestProgress";
import type { Api } from "./api";
import { Progress } from "./Progress";

const CHECK_EVERY_MS = 2000;
/** A finished import is mentioned for this long. */
const RECENT_MS = 10 * 60_000;

/** `onNewFootage`: loads the picker's state again, so footage read so far shows up. */
export function ImportBar({ api, onNewFootage }: { api: Api; onNewFootage: () => void }) {
  const [info, setInfo] = useState<{ progress?: IngestProgress; stale?: boolean }>({});
  const phase = useRef<IngestProgress["phase"] | undefined>(undefined);
  const reload = useRef(onNewFootage);
  reload.current = onNewFootage;

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const check = () =>
      api.getIngest().then((next) => {
        const was = phase.current;
        phase.current = next.progress?.phase;
        if ((was === "looking" || was === "reading") && (next.progress?.phase === "finished" || next.progress?.phase === "stopped")) reload.current();
        setInfo(next);
      }, () => {}).finally(() => (timer = setTimeout(check, CHECK_EVERY_MS)));
    void check();
    return () => clearTimeout(timer);
  }, [api]);

  const p = info.progress;
  if (!p) return null;
  const now = Date.now();
  const carryOn = "Run npm run ingest to carry on: it skips what it has read.";
  if (info.stale) {
    const at = p.phase === "reading" ? `${p.done.toLocaleString("en-US")} of ${p.total.toLocaleString("en-US")} new files` : "while looking through the folders";
    return <p className="notice import-bar">The import stopped at {at} without finishing. {carryOn}</p>;
  }
  if (p.phase === "stopped") return <p className="notice import-bar">{describe(p, now)}. {carryOn}</p>;
  if (p.phase === "finished") {
    return now - Date.parse(p.updatedAt) < RECENT_MS ? <p className="notice import-bar">{describe(p, now)}.</p> : null;
  }
  const reading = p.phase === "reading";
  const counts = `${p.added.toLocaleString("en-US")} added, ${p.otherYear.toLocaleString("en-US")} from other years`;
  return (
    <div className="import-bar">
      <Progress
        label={reading ? "Importing new photos and videos" : `Import: looking through the folders (${p.found.toLocaleString("en-US")} found)`}
        progress={reading ? { done: p.done, total: p.total } : undefined}
        note={reading ? [counts, timeLeft(p, now)].filter(Boolean).join(" · ") : undefined}
      />
      {reading && p.added > 0 && <button onClick={() => reload.current()}>Show the footage added so far</button>}
    </div>
  );
}
