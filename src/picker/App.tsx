/** The picker: the year grid on the left, the selected day's events and footage on the right. */
import { useEffect, useMemo, useRef, useState } from "react";
import type { State } from "../server/state";
import type { Picks } from "../shared/schema";
import { nightDate } from "../shared/dates";
import { coverForDay } from "../shared/days";
import { Grid } from "../ui/Grid";
import { formatDuration } from "../shared/renderTime";
import { turnOf, turnTransform } from "../shared/rotation";
import { createApi, type RenderStatus } from "./api";
import { ClosingPreview } from "./ClosingPreview";
import { markTutorialSeen, Tutorial, tutorialSeen } from "./Tutorial";
import { Background, type BedStatus } from "./Background";
import { EventPanel } from "./EventPanel";
import { ImportBar } from "./ImportBar";
import { NamesBar } from "./NamesBar";
import { createSaver, type History } from "./saver";
import { UnmatchedTray } from "./UnmatchedTray";

const api = createApi();

/** The render button: its estimate before, its stage and time left during. */
export function renderLabel(r: RenderStatus): string {
  if (r.state !== "running") return r.estimate !== undefined ? `Render (${formatDuration(r.estimate)})` : "Render";
  const left = r.secondsLeft !== undefined ? `, ${formatDuration(r.secondsLeft)} left` : "";
  return r.stage === "preparing" ? `Preparing clips${left}` : `Rendering ${Math.round(r.progress * 100)}%${left}`;
}

export function App() {
  const [state, setState] = useState<State>();
  const [error, setError] = useState<string>();
  const [selected, setSelected] = useState<string>();
  const [render, setRender] = useState<RenderStatus>({ state: "idle", progress: 0 });
  const [closing, setClosing] = useState(false);
  // The guide opens by itself on a first visit; Guide opens it again.
  const [guide, setGuide] = useState(() => typeof localStorage !== "undefined" && !tutorialSeen(localStorage));
  const closeGuide = () => (setGuide(false), markTutorialSeen(localStorage));
  const [bed, setBed] = useState<BedStatus>({ missing: [], scanning: false });
  const [history, setHistory] = useState<History>({ undo: 0, redo: 0 });
  const folders = JSON.stringify(state?.picks.bed?.folders ?? []);

  // While the server reads stills for the bed folders, check on it.
  useEffect(() => {
    // Each check brings the stills read so far, so the section is right even when a scan finished before it asked.
    let timer: ReturnType<typeof setTimeout> | undefined;
    const check = () => api.getBed().then((b) => {
      setBed(b);
      setState((s) => s && { ...s, bed: b.items });
      if (b.scanning) timer = setTimeout(check, 1500);
    }, () => {});
    void check();
    return () => clearTimeout(timer);
  }, [folders]);

  useEffect(() => {
    api.getState().then(setState, (e: Error) => setError(e.message));
    api.renderStatus().then(setRender, () => {});
  }, []);

  useEffect(() => {
    if (render.state !== "running") return;
    const t = setInterval(() => api.renderStatus().then(setRender, () => {}), 1000);
    return () => clearInterval(t);
  }, [render.state]);

  const saver = useRef(
    createSaver(api, { events: {}, hidden: [], added: [] }, (s: State) => (setState(s), setError(undefined)), (m) => setError(`Not saved: ${m}`), setHistory),
  );
  // Ctrl+Z undoes the last change to the picks, Ctrl+Y or Ctrl+Shift+Z redoes it; not while typing in a field.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (!(e.ctrlKey || e.metaKey) || (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA"))) return;
      const key = e.key.toLowerCase();
      if (key === "z" && !e.shiftKey) (e.preventDefault(), void saver.current.undo());
      else if (key === "y" || (key === "z" && e.shiftKey)) (e.preventDefault(), void saver.current.redo());
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  useEffect(() => {
    if (state) saver.current.reset(state.picks);
  }, [state === undefined]);
  const save = (change: (p: Picks) => Picks) => void saver.current.edit(change);

  const byEvent = useMemo(() => new Map(state?.resolved.events.map((r) => [r.event.id, r]) ?? []), [state]);
  const mediaById = useMemo(() => new Map(state?.media.map((m) => [m.id, m]) ?? []), [state]);
  const dayOf = (id: string) => {
    const m = mediaById.get(id);
    return m && state && nightDate(m.takenAt, state.config.nightEndsAt);
  };
  if (!state) return <p style={{ padding: 16 }}>{error ?? "Loading..."}</p>;

  const cell = state.cells.find((c) => c.date === selected);
  const openingEvent = state.resolved.opening?.eventId;
  const diveDays = new Set((state.resolved.dives ?? []).map((d) => d.date));
  const unreviewed = state.resolved.events.filter((r) => !r.reviewed && r.items.length).length;

  return (
    <>
      <header>
        <h1>{state.config.year} · pick your footage</h1>
        <span className="muted">{unreviewed ? `${unreviewed} events still on suggestions` : "every event reviewed"}</span>
        <button disabled={!history.undo} onClick={() => void saver.current.undo()} title="Undo the last change (Ctrl+Z)">↶ Undo</button>
        <button disabled={!history.redo} onClick={() => void saver.current.redo()} title="Redo what was undone (Ctrl+Y)">↷ Redo</button>
        <button onClick={() => window.open("http://localhost:3000", "_blank")} title="Start it with: npm run studio">Preview in Studio</button>
        <button onClick={() => setClosing((c) => !c)} title="See the reel's last frame as the export will show it">Closing screen</button>
        <button onClick={() => setGuide(true)} title="How the picker works, step by step">Guide</button>
        <button
          className="primary"
          disabled={render.state === "running"}
          onClick={() => api.startRender().then(setRender, (e: Error) => setError(e.message))}
          title={render.estimate !== undefined ? "Estimated from how fast the last render went" : undefined}
        >
          {renderLabel(render)}
        </button>
        {render.state === "running" && (
          <button onClick={() => api.cancelRender().then(setRender, (e: Error) => setError(e.message))}>Cancel</button>
        )}
      </header>
      {closing && <ClosingPreview api={api} onClose={() => setClosing(false)} />}
      {guide && <Tutorial onClose={closeGuide} />}
      <ImportBar api={api} onNewFootage={() => api.getState().then(setState, () => {})} />
      {render.state === "done" && (
        <p className="notice">Rendered{render.tookSeconds !== undefined ? ` in ${formatDuration(render.tookSeconds).replace(/^about /, "")}` : ""}: {render.output}</p>
      )}
      {render.state === "cancelled" && <p className="notice">Render cancelled.</p>}
      {render.state === "failed" && <p className="notice error">Render failed: {render.error}</p>}
      {error && <p className="notice error">{error}</p>}
      {state.warnings.length > 0 && <p className="notice">{state.warnings.join(" · ")}</p>}
      <NamesBar state={state} save={save} />
      <div className="layout">
        <div className="gridpane">
          <Grid
            cells={state.cells}
            cellPx={30}
            gapPx={5}
            monthLabels
            selected={selected}
            onSelect={(c) => setSelected(c.date)}
            renderSquare={(c) => {
              const r = c.eventIds.map((id) => byEvent.get(id)).find(Boolean);
              if (!r) return null;
              const cover = coverForDay(r, c.date, dayOf, (id) => mediaById.get(id)?.type === "photo");
              return (
                <div style={{ width: "100%", height: "100%", position: "relative", opacity: r.reviewed || !r.items.length ? 1 : 0.55 }}>
                  {cover && <img src={api.mediaUrl(cover, "thumb")} style={{ width: "100%", height: "100%", objectFit: "cover", transform: turnTransform(turnOf(state.picks, cover)) }} />}
                  {r.feature && <span style={{ position: "absolute", right: 2, bottom: 2, width: 7, height: 7, borderRadius: 4, background: "#fff" }} />}
                  {r.event.id === openingEvent && <span style={{ position: "absolute", left: 1, top: -3, fontSize: 13, color: "#ffd34d" }}>★</span>}
                  {diveDays.has(c.date) && <span style={{ position: "absolute", right: 1, top: -2, fontSize: 10, color: "#5ec8f0" }}>▼</span>}
                </div>
              );
            }}
          />
        </div>
        <div>
          {cell ? (
            <EventPanel key={cell.date} state={state} cell={cell} api={api} save={save} />
          ) : (
            <div className="panel">
              <h2>Pick a day</h2>
              <p className="sub">
                Click a square. Coloured squares have events; dimmed ones still use suggested footage. A dot marks events whose name
                is shown in the fly-over, a star the opening moment, a blue arrow a clip the fly-over dives into.
              </p>
            </div>
          )}
          <UnmatchedTray state={state} api={api} save={save} />
          <Background state={state} api={api} save={save} status={bed} />
        </div>
      </div>
    </>
  );
}
