/** One day: its events as tabs, a festival's days as tabs, the footage on offer, and what is picked, in order, with trims. */
import { useEffect, useRef, useState } from "react";
import type { State } from "../server/state";
import type { GridCell } from "../shared/cells";
import { eachDay, nightDate } from "../shared/dates";
import { coverForDay, itemsForDay } from "../shared/days";
import { turnOf, turnTransform, type Turn } from "../shared/rotation";
import { turnedFrame } from "./turned";
import { clipSeconds } from "../shared/storyboard";
import { addEvent, addItem, followNames, hideMedia, moveItem, removeEvent, review, rotateMedia, setCover, setDiveTrim, setFeature, setItems, setOpening, setTrim, toggleDive, toggleItem, tripEvent, type DayRef } from "../shared/picksOps";
import { eventId, type ItemRef, type MediaItem, type Picks } from "../shared/schema";
import type { Api } from "./api";
import { candidatesFor, nearby } from "./candidates";
import { onToggle } from "./onToggle";
import { Trimmer } from "./Trimmer";

type Props = { state: State; cell: GridCell; api: Api; save: (change: (p: Picks) => Picks) => void };

/** How many of the clips on screen are made ready ahead. */
const WARM = 40;

/** Asks the server to get the videos on screen ready to play, in order, whenever the list changes. Draws nothing. */
function Warm({ api, media }: { api: Api; media: (MediaItem | undefined)[] }) {
  const ids = [...new Set(media.filter((m) => m?.type === "video").map((m) => m!.id))].slice(0, WARM).join(",");
  useEffect(() => {
    if (ids) void api.warm(ids.split(",")).catch(() => {});
  }, [api, ids]);
  return null;
}

/** "Wed 17 Jun" */
export const dayLabel = (date: string) =>
  new Date(`${date}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }).replace(",", "");

export function EventPanel({ state, cell, api, save }: Props) {
  /** Footage turned the way the owner set it, in a square box. */
  const turned = (id: string) => ({ transform: turnTransform(turnOf(state.picks, id)) });
  const [tab, setTab] = useState(0);
  const [day, setDay] = useState(cell.date);
  const [widen, setWiden] = useState(false);
  // A multi-day event (a festival, a trip) offers each day's own footage, so a trip's places stay on their own days.
  const [wholeEvent, setWholeEvent] = useState(false);
  const [other, setOther] = useState<string>();
  const [playing, setPlaying] = useState<string>();
  const [dragging, setDragging] = useState<number>();
  const [adding, setAdding] = useState({ count: 0, error: "" });
  // The footage clicked last, and whether that click picked it: Shift+click does the same to every clip in between.
  const [anchor, setAnchor] = useState<{ media: string; on: boolean }>();
  const addFiles = useRef<(files: File[]) => void>(undefined);
  const top = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // A new day opens at its top (its cover), even when the page was scrolled down through the last day's list.
    if (top.current && top.current.getBoundingClientRect().top < 0) top.current.scrollIntoView({ block: "start" });
  }, []);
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
      <div className="panel" ref={top}>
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
              <img src={api.mediaUrl(m.id, "thumb")} style={turned(m.id)} alt="" loading="lazy" />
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
  const oneDay = days.length > 0 && !wholeEvent && !widen;
  const candidates = (other ? candidatesFor(r.event, state.media, state.config.nightEndsAt, false, other)
    : oneDay ? candidatesFor(r.event, state.media, state.config.nightEndsAt, false, today)
    : candidatesFor(r.event, state.media, state.config.nightEndsAt, widen)).filter((m) => !hidden.has(m.id));
  const order = new Map(list.map((i, n) => [i.media, n + 1]));
  const isOpening = (id: string) => state.resolved.opening?.media === id;
  const isDive = (id: string) => !!state.picks.dives?.some((d) => d.media === id);
  const when = r.event.until ? `${r.event.date} to ${r.event.until}` : r.event.date;
  // The picture the grid shows for this square: shown first, so what was chosen is seen without looking for it.
  const coverId = coverForDay(r, today ?? r.event.date, dayOf, (id) => byId.get(id)?.type === "photo");
  const coverItem = coverId ? list.find((i) => i.media === coverId) ?? { media: coverId } : undefined;
  const coverListed = !!coverId && list.some((i) => i.media === coverId);
  const shown = list.find((i) => i.media === playing) ?? (playing && playing === coverId ? coverItem : undefined)
    ?? coverItem ?? list.find((i) => byId.get(i.media)?.type === "video") ?? list[0];
  const shownMedia = shown && byId.get(shown.media);
  const shownAt = shown ? list.findIndex((i) => i.media === shown.media) : -1;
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
  const inList = new Set(list.map((i) => i.media));
  const kindOf = (id: string) => byId.get(id)?.type;
  const photos = list.filter((i) => kindOf(i.media) === "photo").length;
  const videos = list.length - photos;
  const shownOff = candidates.filter((m) => !inList.has(m.id));
  const shownOn = candidates.filter((m) => inList.has(m.id));
  const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;
  /** Puts a new list in place of the square's; Undo (Ctrl+Z) puts the old one back. */
  const bulk = (_said: string, next: ItemRef[]) => save((p) => setItems(p, r, next, at));
  const add = (ms: MediaItem[]) => [...list, ...ms.filter((m) => !inList.has(m.id)).map((m) => ({ media: m.id }))];
  const without = (ids: Set<string>) => list.filter((i) => !ids.has(i.media));
  const clickFootage = (m: MediaItem, shift: boolean) => {
    const from = anchor ? candidates.findIndex((c) => c.id === anchor.media) : -1;
    const to = candidates.findIndex((c) => c.id === m.id);
    if (shift && anchor && from >= 0 && to >= 0) {
      const run = candidates.slice(Math.min(from, to), Math.max(from, to) + 1);
      if (anchor.on) bulk(`Added ${plural(run.filter((c) => !inList.has(c.id)).length, "clip")}`, add(run));
      else bulk(`Removed ${plural(run.filter((c) => inList.has(c.id)).length, "clip")}`, without(new Set(run.map((c) => c.id))));
      return;
    }
    setAnchor({ media: m.id, on: !inList.has(m.id) });
    save((p) => toggleItem(p, r, m.id, at));
  };
  const trim = (mediaId: string, a: number, b: number, duration: number) =>
    save((p) => {
      const next = setTrim(review(p, r), r.event.id, mediaId, a, b, duration, at);
      return setDiveTrim(isOpening(mediaId) ? setOpening(next, { media: mediaId, in: a, out: b }) : next, mediaId, a, b);
    });

  return (
    <div
      className="panel"
      ref={top}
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
      <Warm api={api} media={[shownMedia, ...list.map((i) => byId.get(i.media)), ...candidates]} />
      <h2>
        {r.event.name}
        {state.picks.added.some((e) => e.id === r.event.id) && (
          <button className="title-action" onClick={() => save((p) => removeEvent(p, r.event.id))}
            title="Made in the picker: take it away with its picks (Undo brings it back)">Remove this event</button>
        )}
      </h2>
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
          <p className="player-caption">
            {shown.media === coverId ? <strong className="cover-mark">Cover</strong> : <strong>{shownAt + 1}.</strong>}{" "}
            {shownMedia.type === "video" ? `video, ${shownMedia.duration?.toFixed(1)} s` : "photo"}
            {shown.media === coverId
              ? ` · the picture for ${days.length ? dayLabel(today) : "this square"} in the grid`
              : shownAt >= 0 ? ` of ${list.length} in this square` : ""}
            {shown.media === coverId && !coverListed && (
              <>
                <span style={{ color: "#e0a030" }}> · not in the list below, so the square does not play it</span>{" "}
                <button onClick={() => save((p) => addItem(p, r, shown.media, at))}>Add it</button>
              </>
            )}
            {coverId && shown.media !== coverId && <> <button onClick={() => setPlaying(coverId)}>Show the cover</button></>}
          </p>
          {shownMedia.type === "video" && shownMedia.duration ? (
            <Trimmer
              key={shownMedia.id}
              src={api.mediaUrl(shownMedia.id, "large")}
              poster={api.mediaUrl(shownMedia.id, "thumb")}
              duration={shownMedia.duration}
              turn={turnOf(state.picks, shownMedia.id)}
              aspect={shownMedia.width / shownMedia.height}
              value={[shown.in ?? 0, shown.out ?? shownMedia.duration]}
              onChange={([a, b]) => trim(shownMedia.id, a, b, shownMedia.duration!)}
            />
          ) : (
            <LargePhoto src={api.mediaUrl(shownMedia.id, "large")} turn={turnOf(state.picks, shownMedia.id)} aspect={shownMedia.width / shownMedia.height} />
          )}
        </div>
      )}

      <h3>{days.length ? `${dayLabel(today)} plays, in order` : "In this square, in order"}</h3>
      {list.length === 0 && <p className="muted">Nothing yet: the square shows the event's colour. Click footage below to add it.</p>}
      {list.length > 1 && (
        <div className="row-controls">
          <button onClick={() => bulk(`Removed all ${plural(list.length, "clip")}`, [])}>Remove all {list.length}</button>
          {photos > 0 && videos > 0 && (
            <>
              <button onClick={() => bulk(`Removed ${plural(photos, "photo")}`, list.filter((i) => kindOf(i.media) !== "photo"))}>Remove the {plural(photos, "photo")}</button>
              <button onClick={() => bulk(`Removed ${plural(videos, "video")}`, list.filter((i) => kindOf(i.media) === "photo"))}>Remove the {plural(videos, "video")}</button>
            </>
          )}
        </div>
      )}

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
              <img src={api.mediaUrl(m.id, "thumb")} style={turned(m.id)} alt="" />
              <div>
                <div>
                  {n + 1}. {m.type === "video" ? `Video, ${m.duration?.toFixed(1)} s` : "Photo"}
                  {m.timeSource === "assigned" ? " · added by hand" : ` · ${m.takenAt.slice(11, 16)}`}
                  {item.in !== undefined && <span className="muted"> · {item.in.toFixed(1)}–{item.out?.toFixed(1)} s</span>}
                  {coverId === m.id && <span className="cover-mark"> · cover</span>}
                  {turnOf(state.picks, m.id) > 0 && <span className="muted"> · turned {turnOf(state.picks, m.id)}°</span>}
                  {isOpening(m.id) && <span style={{ color: "#ffd34d" }} title="The opening plays its trimmed part (1 to 10 s), or 2 s untrimmed"> · opening, {clipSeconds(item, 2).toFixed(1)} s</span>}
                  {isDive(m.id) && <span style={{ color: "#5ec8f0" }} title="A dive plays its trimmed part (1 to 10 s), or 3 s untrimmed"> · dived into, {clipSeconds(item, 3).toFixed(1)} s</span>}
                  {m.timeSource === "file-date" && <span style={{ color: "#e0a030" }}> · date from file</span>}
                  {elsewhere && <span style={{ color: "#e0a030" }}> · filmed on another day</span>}
                </div>
                <div className="path">{m.path}</div>
                <div className="actions" onClick={(e) => e.stopPropagation()}>
                  <button onClick={() => save((p) => setCover(p, r, m.id, days.length ? today : undefined))} disabled={coverId === m.id}
                    title={days.length ? `The picture for ${dayLabel(today)} in the grid` : "The picture for this square in the grid"}>
                    {coverId === m.id ? "The cover" : "Cover"}
                  </button>
                  <button onClick={() => save((p) => setOpening(p, isOpening(m.id) ? undefined : { media: m.id, in: item.in, out: item.out }))}>
                    {isOpening(m.id) ? "Not the opening" : "Use as opening"}
                  </button>
                  {m.type === "video" && (
                    <button onClick={() => save((p) => toggleDive(p, { media: m.id, in: item.in, out: item.out }))}
                      title="On the way through the year the camera goes down into this square, plays the clip's trimmed part full screen, and flies on">
                      {isDive(m.id) ? "No dive" : "Dive in here"}
                    </button>
                  )}
                  <button onClick={() => save((p) => rotateMedia(p, m.id, -90))} title="Turn it a quarter turn anticlockwise, everywhere it is shown">⟲</button>
                  <button onClick={() => save((p) => rotateMedia(p, m.id, 90))} title="Turn it a quarter turn clockwise, everywhere it is shown">⟳</button>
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

      <h3>Footage from {other ? dayLabel(other) : oneDay ? dayLabel(today) : `${widen ? "around " : ""}this event`}</h3>
      <div className="row-controls">
        {!other && days.length > 0 && (
          <label className="check">
            <input type="checkbox" checked={wholeEvent || widen} disabled={widen} onChange={(e) => setWholeEvent(e.target.checked)} />
            Show the whole event
          </label>
        )}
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
        {shownOff.length > 0 && <button onClick={() => bulk(`Added ${plural(shownOff.length, "clip")}`, add(shownOff))}>Add all {shownOff.length} shown</button>}
        {shownOn.length > 0 && (
          <button onClick={() => bulk(`Removed ${plural(shownOn.length, "clip")}`, without(new Set(shownOn.map((m) => m.id))))}>Remove the {shownOn.length} shown</button>
        )}
      </div>
      {candidates.length > 1 && <p className="muted hint">Shift+click picks or drops every clip between your last click and this one.</p>}
      {candidates.length === 0 && <p className="muted">No footage found for {other ? "that day" : "these days"}.</p>}
      <div className="thumbs">
        {candidates.map((m) => (
          <div key={m.id} className={`thumb${order.has(m.id) ? " picked" : ""}${anchor?.media === m.id ? " anchor" : ""}`}
            onMouseDown={(e) => e.shiftKey && e.preventDefault()} onClick={(e) => clickFootage(m, e.shiftKey)}
            title={`${m.path}\n${m.takenAt}`}>
            <img src={api.mediaUrl(m.id, "thumb")} style={turned(m.id)} alt="" loading="lazy" />
            <span className="badge">{m.type === "video" ? `▶ ${m.duration?.toFixed(0)}s` : m.takenAt.slice(11, 16)}</span>
            {order.has(m.id) && <span className="num">{order.get(m.id)}</span>}
            {m.timeSource === "file-date" && <span className="warn">date from file</span>}
          </div>
        ))}
      </div>
    </div>
  );
}

/** The large preview of a photo; a turned one sits in a frame of its turned shape (see turned.ts). */
function LargePhoto({ src, turn, aspect }: { src: string; turn: Turn; aspect: number }) {
  if (!turn) return <img src={src} alt="" />;
  const { frame, media } = turnedFrame(turn, aspect, 420);
  return <div style={frame}><img src={src} style={media} alt="" /></div>;
}
