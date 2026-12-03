/** One day: its events as tabs, a festival's days as tabs, the footage on offer, and what is picked, in order, with trims. */
import { useEffect, useRef, useState } from "react";
import type { State } from "../server/state";
import type { GridCell } from "../shared/cells";
import { eachDay, nightDate } from "../shared/dates";
import { coverForDay, itemsForDay } from "../shared/days";
import { clipSeconds } from "../shared/storyboard";
import { addEvent, addItem, followNames, hideMedia, moveItem, review, setCover, setDiveTrim, setFeature, setOpening, setTrim, toggleDive, toggleItem, tripEvent, type DayRef } from "../shared/picksOps";
import { eventId, type Picks } from "../shared/schema";
import type { Api } from "./api";
import { candidatesFor, nearby } from "./candidates";
import { onToggle } from "./onToggle";
import { Trimmer } from "./Trimmer";

type Props = { state: State; cell: GridCell; api: Api; save: (change: (p: Picks) => Picks) => void };

/** "Wed 17 Jun" */
export const dayLabel = (date: string) =>
  new Date(`${date}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }).replace(",", "");

export function EventPanel({ state, cell, api, save }: Props) {
  const [tab, setTab] = useState(0);
  const [day, setDay] = useState(cell.date);
  const [widen, setWiden] = useState(false);
  const [other, setOther] = useState<string>();
  const [playing, setPlaying] = useState<string>();
  const [dragging, setDragging] = useState<number>();
  const [adding, setAdding] = useState({ count: 0, error: "" });
  const addFiles = useRef<(files: File[]) => void>(undefined);
  useEffect(() => {
    // Ctrl+V of a copied photo anywhere in the picker, except while typing in a field.
    const onPaste = (e: ClipboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA")) return;
      const image = [...(e.clipboardData?.items ?? [])].find((i) => i.type.startsWith("image/"))?.getAsFile();
      if (!image) return;
      e.preventDefault();
      addFiles.current?.([image]);
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, []);
  const events = cell.eventIds.map((id) => state.resolved.events.find((r) => r.event.id === id)!).filter(Boolean);
  const r = events[Math.min(tab, events.length - 1)];
  if (!r) {
    const hiddenIds = new Set(state.picks.hidden);
    const around = nearby(cell.date, state.media, state.config.nightEndsAt).filter((m) => !hiddenIds.has(m.id));
    const makeEvent = () => {
      const name = window.prompt(`Name of the event on ${dayLabel(cell.date)}?`);
      if (!name) return;
      const kind = window.prompt("Kind (concert, festival, comedy, other)?", "other") || "other";
      save((p) => addEvent(p, { id: eventId({ date: cell.date, name }), date: cell.date, name, kind }));
    };
    // A trip's day: the whole trip can become one event, each of its days showing what was filmed then.
    const trip = (state.trips ?? []).find((t) => t.from <= cell.date && cell.date <= t.to);
    const asEvent = trip && tripEvent(trip, state.config.year);
    return (
      <div className="panel">
        <h2>{dayLabel(cell.date)}</h2>
        <p className="sub">No event on this day{trip ? `, during the trip ${trip.label ? `to ${trip.label} ` : ""}(${dayLabel(trip.from)} to ${dayLabel(trip.to)})` : ""}.</p>
        <div className="row-controls">
          {asEvent && (
            <button className="primary" onClick={() => save((p) => addEvent(p, asEvent))}
              title="One event over the trip's days; each day's square plays what was filmed that day, like a festival's">
              Make this trip an event
            </button>
          )}
          <button onClick={makeEvent}>Make an event on this day</button>
        </div>
        <h3>Footage within a week ({around.length})</h3>
        {around.length === 0 && <p className="muted">Nothing filmed within a week of this day.</p>}
        <div className="thumbs">
          {around.map((m) => (
            <div key={m.id} className="thumb" title={`${m.path}\n${m.takenAt}`}>
              <img src={api.mediaUrl(m.id, "thumb")} alt="" loading="lazy" />
              <span className="badge">{dayLabel(nightDate(m.takenAt, state.config.nightEndsAt))}{m.type === "video" ? ` ▶ ${m.duration?.toFixed(0)}s` : ""}</span>
              <div style={{ position: "absolute", bottom: 4, left: 4 }}>
                <button onClick={() => save((p) => hideMedia(p, m.id))} title="Leave it out of the reel everywhere">Hide</button>
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  const byId = new Map(state.media.map((m) => [m.id, m]));
  const hidden = new Set(state.picks.hidden);
  const dayOf = (id: string) => {
    const m = byId.get(id);
    return m && nightDate(m.takenAt, state.config.nightEndsAt);
  };
  const days = r.event.until ? eachDay(r.event.date, r.event.until) : [];
  const today = days.includes(day) ? day : days[0];
  const list = days.length ? itemsForDay(r, today, dayOf) : r.items;
  const at: DayRef | undefined = days.length ? { day: today, plays: list } : undefined;
  const candidates = (other ? candidatesFor(r.event, state.media, state.config.nightEndsAt, false, other)
    : candidatesFor(r.event, state.media, state.config.nightEndsAt, widen)).filter((m) => !hidden.has(m.id));
  const order = new Map(list.map((i, n) => [i.media, n + 1]));
  const isOpening = (id: string) => state.resolved.opening?.media === id;
  const isDive = (id: string) => !!state.picks.dives?.some((d) => d.media === id);
  const when = r.event.until ? `${r.event.date} to ${r.event.until}` : r.event.date;
  const shown = list.find((i) => i.media === playing) ?? list.find((i) => byId.get(i.media)?.type === "video") ?? list[0];
  const shownMedia = shown && byId.get(shown.media);
  addFiles.current = async (files) => {
    setAdding({ count: files.length, error: "" });
    for (const file of files) {
      const name = file.name && /\.\w+$/.test(file.name) ? file.name : `pasted.${file.type.split("/")[1] === "jpeg" ? "jpg" : file.type.split("/")[1] || "png"}`;
      try {
        const { media } = await api.upload(file, name, r.event.id, today ?? r.event.date);
        save((p) => addItem(p, r, media.id, at));
      } catch (err) {
        setAdding((a) => ({ ...a, error: `${name}: ${(err as Error).message}` }));
      }
      setAdding((a) => ({ ...a, count: a.count - 1 }));
    }
  };
  const trim = (mediaId: string, a: number, b: number, duration: number) =>
    save((p) => {
      const next = setTrim(review(p, r), r.event.id, mediaId, a, b, duration, at);
      return setDiveTrim(isOpening(mediaId) ? setOpening(next, { media: mediaId, in: a, out: b }) : next, mediaId, a, b);
    });

  return (
    <div
      className="panel"
      onDragOver={(e) => e.dataTransfer.types.includes("Files") && e.preventDefault()}
      onDrop={(e) => {
        if (!e.dataTransfer.files.length) return;
        e.preventDefault();
        void addFiles.current?.([...e.dataTransfer.files]);
      }}
    >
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
      {days.length > 0 && (
        <div className="tabs">
          {days.map((d) => (
            <button key={d} className={d === today ? "day on" : "day"} onClick={() => (setDay(d), setPlaying(undefined))}>
              {dayLabel(d)}{r.days[d] ? " •" : ""}
            </button>
          ))}
        </div>
      )}
      <label className="check">
        <input type="checkbox" checked={r.feature} onChange={onToggle(save, (p, on) => setFeature(p, r, on))} />
        Show its name in the fly-over
      </label>
      {r.named === "own" && state.picks.names && (
        <button onClick={() => save((p) => followNames(p, r))} title="Name it or not by its kind, like the other events">Follow the kinds</button>
      )}
      {r.named === "kind" && <span className="muted">named for being a {r.event.kind}</span>}
      {!r.reviewed && r.items.length > 0 && <button onClick={() => save((p) => review(p, r))}>Keep these suggestions</button>}

      {shown && shownMedia && (
        <div className="player">
          {shownMedia.type === "video" && shownMedia.duration ? (
            <Trimmer
              key={shownMedia.id}
              src={api.mediaUrl(shownMedia.id, "large")}
              poster={api.mediaUrl(shownMedia.id, "thumb")}
              duration={shownMedia.duration}
              value={[shown.in ?? 0, shown.out ?? shownMedia.duration]}
              onChange={([a, b]) => trim(shownMedia.id, a, b, shownMedia.duration!)}
            />
          ) : (
            <img src={api.mediaUrl(shownMedia.id, "large")} alt="" />
          )}
        </div>
      )}

      <h3>{days.length ? `${dayLabel(today)} plays, in order` : "In this square, in order"}</h3>
      {list.length === 0 && <p className="muted">Nothing yet: the square shows the event's colour. Click footage below to add it.</p>}
      <div className="picked-list">
        {list.map((item, n) => {
          const m = byId.get(item.media);
          if (!m) return null;
          const elsewhere = days.length ? dayOf(m.id) !== today : !(dayOf(m.id)! >= r.event.date && dayOf(m.id)! <= (r.event.until ?? r.event.date));
          return (
            <div
              key={item.media}
              className={`item${dragging === n ? " dragging" : ""}${shown?.media === m.id ? " playing" : ""}`}
              draggable
              onClick={() => setPlaying(m.id)}
              onDragStart={() => setDragging(n)}
              onDragEnd={() => setDragging(undefined)}
              onDragOver={(e) => e.preventDefault()}
              onDrop={() => dragging !== undefined && dragging !== n && save((p) => moveItem(review(p, r), r.event.id, dragging, n, at))}
            >
              <img src={api.mediaUrl(m.id, "thumb")} alt="" />
              <div>
                <div>
                  {n + 1}. {m.type === "video" ? `Video, ${m.duration?.toFixed(1)} s` : "Photo"}
                  {m.timeSource === "assigned" ? " · added by hand" : ` · ${m.takenAt.slice(11, 16)}`}
                  {item.in !== undefined && <span className="muted"> · {item.in.toFixed(1)}–{item.out?.toFixed(1)} s</span>}
                  {(days.length ? coverForDay(r, today, dayOf, (id) => byId.get(id)?.type === "photo") : r.cover) === m.id && <span className="muted"> · cover</span>}
                  {isOpening(m.id) && <span style={{ color: "#ffd34d" }} title="The opening plays its trimmed part (1 to 10 s), or 2 s untrimmed"> · opening, {clipSeconds(item, 2).toFixed(1)} s</span>}
                  {isDive(m.id) && <span style={{ color: "#5ec8f0" }} title="A dive plays its trimmed part (1 to 10 s), or 3 s untrimmed"> · dived into, {clipSeconds(item, 3).toFixed(1)} s</span>}
                  {m.timeSource === "file-date" && <span style={{ color: "#e0a030" }}> · date from file</span>}
                  {elsewhere && <span style={{ color: "#e0a030" }}> · filmed on another day</span>}
                </div>
                <div className="path">{m.path}</div>
                <div className="actions" onClick={(e) => e.stopPropagation()}>
                  <button onClick={() => save((p) => setCover(p, r, m.id, days.length ? today : undefined))}
                    title={days.length ? `The picture for ${dayLabel(today)} in the grid` : "The picture for this square in the grid"}>Cover</button>
                  <button onClick={() => save((p) => setOpening(p, isOpening(m.id) ? undefined : { media: m.id, in: item.in, out: item.out }))}>
                    {isOpening(m.id) ? "Not the opening" : "Use as opening"}
                  </button>
                  {m.type === "video" && (
                    <button onClick={() => save((p) => toggleDive(p, { media: m.id, in: item.in, out: item.out }))}
                      title="On the way through the year the camera goes down into this square, plays the clip's trimmed part full screen, and flies on">
                      {isDive(m.id) ? "No dive" : "Dive in here"}
                    </button>
                  )}
                  <button onClick={() => save((p) => toggleItem(p, r, m.id, at))}>Remove</button>
                  <button onClick={() => save((p) => hideMedia(p, m.id))} title="Leave it out of the reel everywhere">Hide</button>
                  <button onClick={() => void navigator.clipboard?.writeText(m.path)}>Copy path</button>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <p className="muted">
        Paste a copied photo (Ctrl+V) or drop files here to add them to {days.length ? dayLabel(today) : "this square"}.
        {adding.count > 0 && ` Adding ${adding.count} file${adding.count > 1 ? "s" : ""}…`}
      </p>
      {adding.error && <p className="notice error" style={{ margin: "0 0 10px" }}>Not added: {adding.error}</p>}

      <h3>Footage from {other ? dayLabel(other) : `${widen ? "around " : ""}this event`}</h3>
      <div className="row-controls">
        {!other && (
          <label className="check">
            <input type="checkbox" checked={widen} onChange={(e) => setWiden(e.target.checked)} />
            Show a week either side
          </label>
        )}
        <label className="check">
          Another day
          <input type="date" min={`${state.config.year}-01-01`} max={`${state.config.year}-12-31`} value={other ?? ""}
            onChange={(e) => setOther(e.target.value || undefined)} />
        </label>
        {other && <button onClick={() => setOther(undefined)}>Back to this event</button>}
      </div>
      {candidates.length === 0 && <p className="muted">No footage found for {other ? "that day" : "these days"}.</p>}
      <div className="thumbs">
        {candidates.map((m) => (
          <div key={m.id} className={`thumb${order.has(m.id) ? " picked" : ""}`} onClick={() => save((p) => toggleItem(p, r, m.id, at))}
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
