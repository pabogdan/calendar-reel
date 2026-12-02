# Choosing what the reel shows: per-day clips, pasted photos, named kinds, bed folders

Date: 2026-12-02. Status: approved by the owner. Builds on `2026-12-01-calendar-reel-design.md` and `2026-12-02-footage-bed-design.md`.

## Intent

The owner wants control over what the reel shows, chosen while watching it, in the picker they already have:

- what each event square plays, down to each day of a festival ("day 3 of a festival plays this clip"), watched at a usable size while choosing;
- photos that are not on disk yet (most footage still has to be downloaded from an online photo library), added by copying a photo there and pasting it onto a square;
- which events get their name in the fly-over, chosen by kind (just concerts, all events, only "other") instead of one tick at a time;
- which footage the background bed is made from: a few folders the owner names, sampled at random but still tied to the dates of the year.

"Edit" means changing what a square plays (which clips, which seconds), not editing the original files. Nothing here touches the originals.

## Goals

1. **Per-day clip lists.** A multi-day event has its own list of clips for each of its days. Each day starts as today's behaviour (what was filmed that day, else all of the event's footage) until the owner makes a choice for it.
2. **A real player.** Clicking a clip in a square's list plays it large, with the in/out trim under it. Each clip shows where its original file is.
3. **Footage from another day.** A square can take footage dated to any day, not only its own nights.
4. **Paste and drop.** Ctrl+V of a copied image adds it to the open square (and day). Dropping photo or video files onto the panel does the same. Both are stored as copies and imported on the spot.
5. **Names by kind.** One setting chooses which kinds of event are named in the fly-over: all, or any set of kinds. The per-event tick stays as an exception either way.
6. **Bed folders.** The owner names folders for the bed. The bed then uses only footage from those folders, nearest in date to each week first, shuffled among close matches; a Shuffle button deals again.

## Non-goals

- No editing of original files and no opening them in other programs.
- No connection to the online photo library itself (no sign-in, no API). Download and copy-paste are the owner's.
- No change to the reel's look: bed geometry, caption style and timing, camera and shots stay as built.
- No folder picker dialog: the browser cannot hand the server a folder path, so folders are typed or pasted as paths.

## Anti-goals

- Losing choices: a re-import, a renamed folder or an unplugged disk must not wipe per-day lists, pasted photos or bed settings. (Builder's call, recorded: choices are never deleted. Lists that point at files no longer found keep their entries and show them as missing in the picker's warnings. Re-attaching choices after a folder is renamed is out of scope, since media ids depend on the path.)
- Pasted photos ever being committed: the repo is public.
- The picker and the render disagreeing: whatever the picker shows as chosen (clips, names, bed shuffle) is exactly what renders.
- Silent overcrowding: choosing "all events" for names when far more are named than the fly-over can show, with no word about it.

## Constraints

- Everything personal stays out of the repo's history (see the `reel-privacy` skill). Tests use invented data.
- Choices live in the workspace's `picks.json`, written by the picker through `PUT /api/picks`, validated by the `Picks` schema. Old `picks.json` files must still load unchanged and render as before.
- The picker is a local web app talking to the local server; uploads go through that server.
- Re-running `npm run ingest` rewrites `media.json` from the folders in `reel.config.json` and drops items found nowhere else. Pasted items must survive it.

## Approaches considered

1. **Extend the existing picker** (chosen). It already shows the grid, plays and trims clips, saves to `picks.json`, and the reel reads from there. All four additions fit into it.
2. **A separate editor app.** Duplicates grid, player and saving, and two sets of choices could disagree. Rejected.
3. **Editing `picks.json` by hand.** Loses the point: seeing the video while choosing. Rejected.

For the bed, two behaviours were weighed: mixing a share of random shots from the folders into the date-matched bed, or drawing the bed only from the folders, matched by date. The owner chose the second.

## Decided design

### 1. Per-day lists and the player

- `EventPicks` gains `days`: a map from a date inside the event (ISO `YYYY-MM-DD`) to that day's ordered list of `ItemRef` (media, in, out). It is only used for multi-day events. A day with an entry plays exactly that list (an empty list means the square shows the event's colour). A day without an entry keeps today's rule: what was filmed that day, else all of the event's items. Single-day events keep using `items`.
- In the picker, a multi-day event shows its days as tabs under the event name (weekday and date). The list, add, remove, reorder and trim actions act on the selected day. The first edit to a day copies what it currently plays into `days[date]`, the same way `review()` copies suggestions today.
- The cover and the "name in fly-over" tick stay per event.
- The opening clip may come from any day's list. The resolved opening then carries the date of the day whose list holds it (builder's call, recorded), and the opening plays in, and the pull-back starts from, that day's square rather than the event's first day. When the clip is in the event's main list, the date is the event's first day, as now.
- Clicking a clip in the list plays it in a large player at the top of the panel (the existing `Trimmer`, given the panel's width), with the trim under it. Each clip in the list shows its original file's path in full, with a button that copies it.

### 2. Footage from another day

- Under a square's own footage, a date field (defaulting to the selected day) shows the imported footage of any day of the year, so a clip filed under the wrong date can still be put in this square. The existing "a day either side" option stays.

### 3. Paste and drop

- With a square open, Ctrl+V anywhere in the picker (outside text fields) takes an image from the clipboard; dropping files onto the panel takes photos and videos. Each goes to the open event and, for a multi-day event, the selected day, at the end of its list.
- The server stores each as a copy in a `pasted/` folder at the repo root (the owner's choice), listed in `.gitignore`. Each workspace has its own subfolder, `pasted/<first 12 hex of sha1 of the workspace's absolute path>/` (builder's call, recorded), so no other workspace, the demo included, ever sees one owner's pasted files. File names are `<day>-<content hash>.<ext>`: pasting the same image twice onto the same day gives one file, while pasting it onto two different days gives two items, one per day.
- A pasted image carries no camera time, so it takes the square's day at 12:00 local time, recorded with a new `timeSource` value `"assigned"`. A dropped file keeps its own time when it has a real one (from EXIF, the video's metadata or its file name) inside the reel's year. If that time falls outside the event's days, the file is still added to the square it was dropped on, and the picker marks it "filmed on another day". A dropped file whose only time is the file date, or whose time is outside the reel's year, is `"assigned"` the square's day like a pasted image (builder's call, recorded: a copy's file date is the moment it was copied or downloaded, and media outside the year is filtered out of the state).
- Pasted and dropped items are imported immediately (the same proxies and still as `npm run ingest` makes) and added to `media.json`. The ingest CLI adds the workspace's own `pasted/` subfolder to the folders it reads; `runIngest` takes it as an option, so the demo and tests never read it. Ingest never re-derives the time of an `"assigned"` item, so re-imports keep both the files and their days.
- If `pasted/` is deleted (for example by `git clean -fdx`), the picker lists the missing items in its warnings, as it does for any missing media.

### 4. Names by kind

- `Picks` gains `names`: either `{ "kinds": "all" }` or `{ "kinds": ["concert", ...] }`.
- When `names` is set, an event is named when its kind is in the set, unless its own tick says otherwise (`feature: true` names it, `feature: false` leaves it out). The current fallback that names the 8 events with the most footage applies only when `names` is not set.
- The picker shows the setting at the top: "Names in the fly-over: All · or kinds" with one toggle per kind used in the year's events, and a line under it: "N events named; about M fit". M is how many captions the storyboard actually keeps (it allows one name per week and drops ones that come too early or collide), so the owner sees what is lost before rendering.
- The per-event checkbox shows whether the event is named by the kind rule or by its own tick, and can return to following the rule.

### 5. Bed folders

- `Picks` gains `bed`: `{ "folders": [paths], "seed": number }`. With no folders, the bed is exactly as now (all imported footage, nearest dates first).
- A "Background" section in the picker lists the folders, with a path field and Add, and Remove per folder. It shows how many photos and videos each holds and whether their stills are ready.
- The bed only needs stills. Files in a bed folder that are already imported reuse their still. Others get a still pass: one image per photo, one frame per video, kept in the workspace's `proxies/` under their own ids and listed in a new workspace file `bed.json` (id, path, folder, type, day, still). Their day comes from the same time reading the import uses. They are never offered as footage for a square. The pass runs in the server when a folder is added (and again for new files when the picker loads), with progress shown in the section.
- Sampling: for each week of the year, the bed's candidates are the folder footage ordered by distance in days from that week. Of these, the 24 nearest are shuffled with the saved `seed` and the first 12 used (the bed's existing per-week count). Footage with no usable date counts as far from every week, so it only appears where nothing dated is near. A date read only from the file date (`"file-date"`) is not a usable date, since for downloads it is the download moment (builder's call, recorded). Footage whose usable date falls outside the reel's year is left out of the bed altogether (the owner's choice); if that leaves a folder set with nothing in it, the bed falls back to the default and the Background section says so. Hidden footage stays out of the bed.
- Shuffle picks a new random `seed` and saves it, so the picker's preview and the render agree. A small strip in the section shows a few weeks' tiles so the effect of Shuffle can be seen without rendering.

## Order of building

Each part is usable on its own, built in this order: per-day lists and the player; footage from another day; paste and drop; names by kind; bed folders.

## Left to the builder

- Route names and shapes for uploads and the still pass, and how progress is reported.
- How the server learns the repo root for `pasted/` (it already finds the repo root to read `reel.local.json`).
- Whether the "about M fit" count is computed in the picker from the shared storyboard code or returned by the server.
- The exact layout and styling of the new panel parts, within the existing picker style.
