# Renaming an event in the picker

## Why

The only way to change an event's name was to edit `events.json` by hand. Names the Instagram import guessed from
captions can be wrong (a caption of only other people's handles), and a name shows in the fly-over and on dives, so the
owner needs to fix it where they are working: in the picker.

## Goals

- The event panel's heading is a text box; the name typed there is the event's name in the picker and the reel.
- The event keeps its footage, cover, name tick, opening and dives when renamed.
- Emptying the box brings the original name back.

Non-goals: renaming days, trips or kinds; changing an event's date.

Anti-goal: the picker never rewrites `events.json`, the owner's own list.

## Approaches

1. **Save the name in `picks.json`** (chosen): an optional `name` on the event's picks entry, applied where picks are
   resolved. Saved like every other choice in the picker, never touches the owner's list, survives a re-import.
   `events.json` keeps the old name.
2. Write the name into `events.json`: needs a new server endpoint, and rewrites a file the owner also edits by hand.

## Design

- `EventPicks.name`: optional, non-empty. `resolvePicks` puts it on the resolved event, so every reader of
  `r.event.name` (panel, tabs, fly-over, dive titles) shows it. The event's id does not change.
- `rename(picks, r, name)` in `picksOps`: a trimmed name equal to the original, or empty, removes the override; anything
  else sets it. Like the name tick, renaming keeps the event's suggested footage as its list (an entry in picks is a
  reviewed event: without this the square would lose its footage).
- The panel's heading is an input; it saves on Enter or when it loses focus, and Escape puts the shown name back.

Left to the builder: styling the box to read as a heading.
