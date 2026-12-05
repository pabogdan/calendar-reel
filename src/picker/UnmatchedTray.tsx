/** Footage from days without an event: make an event from it, or hide it. Hidden footage can come back from here. */
import { turnOf, turnTransform } from "../shared/rotation";
import type { State } from "../server/state";
import { nightDate } from "../shared/dates";
import { addEvent, hideMedia, unhideMedia } from "../shared/picksOps";
import { eventId, type Picks } from "../shared/schema";
import type { Api } from "./api";

type Props = { state: State; api: Api; save: (change: (p: Picks) => Picks) => void };

export function UnmatchedTray({ state, api, save }: Props) {
  const hidden = new Set(state.picks.hidden);
  const byId = new Map(state.media.map((m) => [m.id, m]));
  const loose = state.matched.unmatched.filter((id) => !hidden.has(id)).map((id) => byId.get(id)!).filter(Boolean);
  const hiddenItems = state.picks.hidden.map((id) => byId.get(id)).filter((m) => m !== undefined);

  const makeEvent = (id: string) => {
    const m = byId.get(id)!;
    const unsure = m.timeSource === "file-date" ? " (careful: this date comes from the file, not the camera)" : "";
    const name = window.prompt(`Name of this event on ${nightDate(m.takenAt, state.config.nightEndsAt)}${unsure}?`, m.folder);
    if (!name) return;
    const kind = window.prompt("Kind (concert, festival, comedy, other)?", "concert") || "other";
    const date = nightDate(m.takenAt, state.config.nightEndsAt);
    save((p) => addEvent(p, { id: eventId({ date, name }), date, name, kind }));
  };

  return (
    <div className="panel">
      <h2>Footage without an event ({loose.length})</h2>
      <p className="sub">From days with nothing on the calendar. Make an event from one to give it a square.</p>
      <div className="thumbs">
        {loose.map((m) => (
          <div key={m.id} className="thumb" title={`${m.path}\n${m.takenAt}`}>
            <img src={api.mediaUrl(m.id, "thumb")} style={{ transform: turnTransform(turnOf(state.picks, m.id)) }} alt="" loading="lazy" />
            <span className="badge">{nightDate(m.takenAt, state.config.nightEndsAt)}</span>
            {m.timeSource === "file-date" && <span className="warn" style={{ bottom: 40 }}>date from file</span>}
            <div style={{ position: "absolute", bottom: 4, left: 4, right: 4, display: "flex", gap: 4 }}>
              <button onClick={() => makeEvent(m.id)}>Event</button>
              <button onClick={() => save((p) => hideMedia(p, m.id))}>Hide</button>
            </div>
          </div>
        ))}
      </div>
      {hiddenItems.length > 0 && (
        <>
          <h3>Hidden ({hiddenItems.length})</h3>
          <div className="thumbs">
            {hiddenItems.map((m) => (
              <div key={m.id} className="thumb" style={{ opacity: 0.6 }}>
                <img src={api.mediaUrl(m.id, "thumb")} style={{ transform: turnTransform(turnOf(state.picks, m.id)) }} alt="" loading="lazy" />
                <div style={{ position: "absolute", bottom: 4, left: 4 }}>
                  <button onClick={() => save((p) => unhideMedia(p, m.id))}>Unhide</button>
                </div>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
