/** One day: its events as tabs, the footage on offer, and what is picked, in order, with trims. */
import { useState } from "react";
import type { State } from "../server/state";
import type { GridCell } from "../shared/cells";
import { hideMedia, moveItem, review, setCover, setFeature, setOpening, setTrim, toggleItem } from "../shared/picksOps";
import type { Picks } from "../shared/schema";
import type { Api } from "./api";
import { candidatesFor } from "./candidates";
import { Trimmer } from "./Trimmer";

type Props = { state: State; cell: GridCell; api: Api; save: (change: (p: Picks) => Picks) => void };

export function EventPanel({ state, cell, api, save }: Props) {
  const [tab, setTab] = useState(0);
  const [widen, setWiden] = useState(false);
  const [dragging, setDragging] = useState<number>();
  const events = cell.eventIds.map((id) => state.resolved.events.find((r) => r.event.id === id)!).filter(Boolean);
  const r = events[Math.min(tab, events.length - 1)];
  if (!r) {
    return (
      <div className="panel">
        <h2>{cell.date}</h2>
        <p className="sub">No event on this day. Footage from days without events is in the tray below.</p>
      </div>
    );
  }

  const byId = new Map(state.media.map((m) => [m.id, m]));
  const hidden = new Set(state.picks.hidden);
  const candidates = candidatesFor(r.event, state.media, state.config.nightEndsAt, widen).filter((m) => !hidden.has(m.id));
  const order = new Map(r.items.map((i, n) => [i.media, n + 1]));
  const isOpening = (id: string) => state.resolved.opening?.media === id;
  const when = r.event.until ? `${r.event.date} to ${r.event.until}` : r.event.date;

  return (
    <div className="panel">
      {events.length > 1 && (
        <div className="tabs">
          {events.map((e, n) => (
            <button key={e.event.id} className={n === tab ? "on" : ""} onClick={() => setTab(n)}>{e.event.name}</button>
          ))}
        </div>
      )}
      <h2>{r.event.name}</h2>
      <p className="sub">
        {when}
        {r.event.venue ? ` · ${r.event.venue}` : ""}
        {r.reviewed ? "" : " · suggested footage, not reviewed yet"}
      </p>
      <label className="check">
        <input type="checkbox" checked={r.feature} onChange={(e) => save((p) => setFeature(p, r, e.target.checked))} />
        Linger here in the fly-over, with a caption
      </label>
      <label className="check">
        <input type="checkbox" checked={widen} onChange={(e) => setWiden(e.target.checked)} />
        Show a day either side
      </label>
      {!r.reviewed && r.items.length > 0 && <button onClick={() => save((p) => review(p, r))}>Keep these suggestions</button>}

      <h3>In this square, in order</h3>
      {r.items.length === 0 && <p className="muted">Nothing yet: the square shows the event's colour. Click footage below to add it.</p>}
      <div className="picked-list">
        {r.items.map((item, n) => {
          const m = byId.get(item.media);
          if (!m) return null;
          return (
            <div
              key={item.media}
              className={`item${dragging === n ? " dragging" : ""}`}
              draggable
              onDragStart={() => setDragging(n)}
              onDragEnd={() => setDragging(undefined)}
              onDragOver={(e) => e.preventDefault()}
              onDrop={() => dragging !== undefined && dragging !== n && save((p) => moveItem(review(p, r), r.event.id, dragging, n))}
            >
              <img src={api.mediaUrl(m.id, "thumb")} alt="" />
              <div>
                <div>
                  {n + 1}. {m.type === "video" ? `Video, ${m.duration?.toFixed(1)} s` : "Photo"} · {m.takenAt.slice(11, 16)}
                  {r.cover === m.id && <span className="muted"> · cover</span>}
                  {isOpening(m.id) && <span style={{ color: "#ffd34d" }}> · opening</span>}
                  {m.timeSource === "file-date" && <span style={{ color: "#e0a030" }}> · date from file</span>}
                </div>
                <div className="actions">
                  <button onClick={() => save((p) => setCover(p, r, m.id))}>Cover</button>
                  <button onClick={() => save((p) => setOpening(p, isOpening(m.id) ? undefined : { media: m.id, in: item.in, out: item.out }))}>
                    {isOpening(m.id) ? "Not the opening" : "Use as opening"}
                  </button>
                  <button onClick={() => save((p) => toggleItem(p, r, m.id))}>Remove</button>
                  <button onClick={() => save((p) => hideMedia(p, m.id))} title="Leave it out of the reel everywhere">Hide</button>
                </div>
                {m.type === "video" && m.duration && (
                  <Trimmer
                    src={api.mediaUrl(m.id, "small")}
                    duration={m.duration}
                    value={[item.in ?? 0, item.out ?? m.duration]}
                    onChange={([a, b]) =>
                      save((p) => {
                        const next = setTrim(review(p, r), r.event.id, m.id, a, b, m.duration!);
                        return isOpening(m.id) ? setOpening(next, { media: m.id, in: a, out: b }) : next;
                      })
                    }
                  />
                )}
              </div>
            </div>
          );
        })}
      </div>

      <h3>Footage from {widen ? "around " : ""}this event</h3>
      {candidates.length === 0 && <p className="muted">No footage found for these days.</p>}
      <div className="thumbs">
        {candidates.map((m) => (
          <div key={m.id} className={`thumb${order.has(m.id) ? " picked" : ""}`} onClick={() => save((p) => toggleItem(p, r, m.id))}
            title={`${m.path}\n${m.takenAt}`}>
            <img src={api.mediaUrl(m.id, "thumb")} alt="" loading="lazy" />
            <span className="badge">{m.type === "video" ? `▶ ${m.duration?.toFixed(0)}s` : m.takenAt.slice(11, 16)}</span>
            {order.has(m.id) && <span className="num">{order.get(m.id)}</span>}
            {m.timeSource === "file-date" && <span className="warn">date from file</span>}
          </div>
        ))}
      </div>
    </div>
  );
}
