/** Which kinds of event are named in the fly-over, and how many of those names it can show. */
import type { State } from "../server/state";
import { setNames } from "../shared/picksOps";
import type { Picks } from "../shared/schema";
import { namedFit } from "./names";

type Props = { state: State; save: (change: (p: Picks) => Picks) => void };

export function NamesBar({ state, save }: Props) {
  const kinds = state.picks.names?.kinds;
  const present = [...new Set(state.resolved.events.map((r) => r.event.kind))].sort();
  const { named, fit } = namedFit(state);
  const on = (kind: string) => kinds === "all" || (Array.isArray(kinds) && kinds.includes(kind));
  const toggle = (kind: string) => {
    const current = kinds === "all" ? present : kinds ?? [];
    const next = current.includes(kind) ? current.filter((k) => k !== kind) : [...current, kind];
    save((p) => setNames(p, { kinds: next }));
  };

  return (
    <div className="names-bar">
      <span>Names in the fly-over:</span>
      <button className={kinds === "all" ? "on" : ""} onClick={() => save((p) => setNames(p, { kinds: "all" }))}>All</button>
      {present.map((kind) => (
        <button key={kind} className={on(kind) && kinds !== "all" ? "on" : ""} onClick={() => toggle(kind)}>{kind}</button>
      ))}
      {kinds ? (
        <button className="link" onClick={() => save((p) => setNames(p, undefined))}>Choose one by one</button>
      ) : (
        <span className="muted">chosen one by one</span>
      )}
      <span
        className={named > fit ? "warn-text" : "muted"}
        title={named > fit ? "Only one name per week shows, and names that come too close together are dropped." : undefined}
      >
        {named} named · about {fit} fit
      </span>
    </div>
  );
}
