/** An event's name as a text box: Enter or leaving it saves, Escape puts the shown name back. */
import { useRef, useState } from "react";

export function NameBox({ name, onRename }: { name: string; onRename: (name: string) => void }) {
  const [draft, setDraft] = useState(name);
  const cancelled = useRef(false);
  return (
    <input
      className="title-name"
      aria-label="Event name"
      title="Rename it here; empty brings back its name from events.json"
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
        if (e.key === "Escape") {
          cancelled.current = true;
          setDraft(name);
          e.currentTarget.blur();
        }
      }}
      onBlur={() => {
        if (cancelled.current) return void (cancelled.current = false);
        if (draft.trim() !== name) onRename(draft);
        setDraft(draft.trim() || name);
      }}
    />
  );
}
