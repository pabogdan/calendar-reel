# Choosing what the reel shows: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let the owner choose, in the picker, what each square plays per day (with a real player), paste or drop photos and videos onto squares, choose which kinds of event are named in the fly-over, and name folders the background bed draws from.

**Architecture:** Every choice is stored in the workspace's `picks.json` (new optional fields `days`, `names`, `bed`), resolved in `src/shared/resolve.ts`, and read by the reel through `/api/reel`. Uploads and the bed's still pass live in the server (`src/server/`), reusing the import code in `src/ingest/`. Pure logic goes in `src/shared/` or small picker modules so it is unit-tested; React components get static-markup tests like `tests/tray-ui.test.tsx`.

**Tech Stack:** TypeScript, React, Express, zod, Remotion 4, Vitest, ffmpeg/ffprobe.

**Spec:** `docs/superpowers/specs/2026-12-02-picker-control-design.md`

## Global Constraints

- The repo is public: tests, fixtures, comments, docs and commit messages use invented data only (see `.claude/skills/reel-privacy`). `pasted/` is gitignored and never committed.
- Old `picks.json` files (without `days`, `names`, `bed`) must load unchanged and resolve exactly as before.
- Writes stay locked to local JSON as now; the only other accepted request body is `application/octet-stream` on the upload route (not CORS-safelisted, so other sites still cannot send it).
- Run tests from PowerShell (`Set-Location G:\calendar-reel; npx vitest run ...`) or `cmd //c "cd /d G:\\calendar-reel && npx vitest run ..."`; Git Bash breaks vitest here.
- Preserve each file's line endings (some files are CRLF, some LF).
- Picker copy is plain English, short, no jargon, matching the existing picker text.
- Work on a new branch `feat/picker-control` cut from `feat/reel` (which is still awaiting the owner's merge decision).

## Review Focus

1. **Old picks.** A `picks.json` without the new fields resolves to the same `Resolved` as before, auto-naming of 8 events included. (Test in Task 1 and Task 3.)
2. **Stale day lists.** `days` entries for dates outside the event's range (the event's dates were edited) are ignored with a warning, and hidden or missing media in a day list are dropped with a warning, like `items`. (Test in Task 1.)
3. **Bad uploads.** An upload with an unsupported extension, an empty body, an unknown event or a day outside the event is refused with a clear message, and leaves no file behind. (Test in Task 2.)
4. **Unplugged bed folder.** A bed folder that does not exist keeps the stills it had (as ingest does for media folders) and is reported "not found" rather than emptying the bed. (Test in Task 4.)
5. **Repeatable bed.** The same pool, cells and seed give the same tiles in the picker and the render; a different seed changes them. (Test in Task 4.)

---

### Task 1: Per-day clip lists, the player, and footage from another day

**Files:**
- Modify: `src/shared/schema.ts` (EventPicks), `src/shared/resolve.ts`, `src/shared/picksOps.ts`, `src/shared/storyboard.ts` (opening cell), `src/reel/Reel.tsx` (use shared `itemsForDay`, opening date), `src/picker/EventPanel.tsx`, `src/picker/Trimmer.tsx` (size only), `src/picker/candidates.ts`
- Create: `src/shared/days.ts`
- Test: `tests/resolve.test.ts`, `tests/picksOps.test.ts`, `tests/storyboard.test.ts`, `tests/candidates.test.ts`, new `tests/panel-ui.test.tsx`

**Interfaces:**
- Produces:
  - `EventPicks.days?: Record<string /* YYYY-MM-DD */, ItemRef[]>`
  - `ResolvedEvent.days: Record<string, ItemRef[]>` (usable entries only, only dates inside the event)
  - `Resolved.opening?: ItemRef & { eventId: string; date: string }`
  - `itemsForDay(r: ResolvedEvent, day: string, dayOf: (mediaId: string) => string | undefined): ItemRef[]` in `src/shared/days.ts`: `r.days[day]` if present, else items filmed that day, else `r.items`
  - `type DayRef = { day: string; plays: ItemRef[] }` in `src/shared/picksOps.ts`; `toggleItem(picks, r, mediaId, at?: DayRef)`, `moveItem(picks, eventId, from, to, at?: DayRef)`, `setTrim(picks, eventId, mediaId, in, out, duration, at?: DayRef)`. With `at`, the edit goes to `days[at.day]`, seeded from `at.plays` the first time.
  - `candidatesFor(event, media, nightEndsAt, widen, day?: string)`: with `day`, footage from that one night only

- [ ] **Step 1: Write the failing tests**

`tests/resolve.test.ts`:
- `"old picks without days resolve exactly as before"`: a fixture picks object with `items`, `cover`, `feature` only; `resolvePicks` result deep-equals the same call before the change (snapshot the expected `events[0]` literally: `{ event, items, cover, feature, reviewed: true, days: {} }`).
- `"a day list keeps only usable media and only dates inside the event"`: event `2026-06-17..2026-06-19`, picks `days: { "2026-06-18": [{media:"a"},{media:"gone"}], "2026-06-25": [{media:"a"}] }`; expect `days` to equal `{ "2026-06-18": [{ media: "a" }] }` and warnings to contain one line mentioning `gone` and one mentioning `2026-06-25`.
- `"the opening found in a day list carries that day"`: opening `{ media: "a" }` where `a` is only in `days["2026-06-18"]`; expect `opening.date === "2026-06-18"`; with `a` in `items`, `opening.date === event.date`.

`tests/picksOps.test.ts`:
- `"the first edit to a day copies what it plays, then changes it"`: `toggleItem(EMPTY_PICKS, r, "c", { day: "2026-06-18", plays: [{ media: "a" }, { media: "b" }] })` gives `events[id].days["2026-06-18"]` = `[a, b, c]` and leaves `items` as `review()` makes them.
- `"moving and trimming act on the chosen day only"`: `moveItem(..., 1, 0, at)` and `setTrim(..., at)` change `days[day]`, not `items`.

`tests/days.test.ts` (new): `itemsForDay` returns the day list when present (even empty), else filmed-that-day, else all items.

`tests/storyboard.test.ts`: `"the opening starts from the square of its own day"`: resolved with `opening.date = "2026-06-18"` puts the opening camera on that date's cell (`row + 0.5`, `col + 0.5`).

`tests/candidates.test.ts`: `"a chosen day shows that night's footage only"`.

`tests/panel-ui.test.tsx` (new, static markup like `tray-ui.test.tsx`): a multi-day event's panel renders one tab per day with its weekday and date; a single-day event renders none; each listed clip shows its full original path.

- [ ] **Step 2: Run them to verify they fail**

Run: `npx vitest run tests/resolve.test.ts tests/picksOps.test.ts tests/days.test.ts tests/storyboard.test.ts tests/candidates.test.ts tests/panel-ui.test.tsx`
Expected: FAIL (missing `days`, `itemsForDay`, `opening.date`, day tabs).

- [ ] **Step 3: Implement**

- Schema: `days: z.record(isoDate, z.array(ItemRef)).optional()` on `EventPicks`.
- `resolvePicks`: build `days` per reviewed event with the same usable/hidden filtering and warnings as `items`; a date outside `event.date..(event.until ?? event.date)` gives the warning `${name}: footage chosen for ${date}, which is not one of its days, left out`. Unreviewed events get `days: {}`. Opening owner search: first an event whose `items` or any `days` list holds the clip; `date` = the day list's date, else `event.date`; the night-date fallback keeps `date = event.date`.
- `storyboard.ts`: `openingCell = cellOfDate.get(resolved.opening.date)`.
- `Reel.tsx`: drop the local `itemsForDay`; import the shared one with `dayOf = (id) => data.media[id]?.day`; `openingDate = opening?.date`.
- `EventPanel.tsx`: for a multi-day event, day tabs (`Wed 17 Jun` style via `toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" })`, default the cell's own date). The list shows `itemsForDay(r, day, dayOf)`; every list action passes `{ day, plays: thatList }`. Clicking a list item selects it; the selected item's `Trimmer` is drawn once at the top of the panel at full panel width (others show no player). Each list item shows `m.path` in a muted line with a "Copy path" button (`navigator.clipboard.writeText`). Under the footage grid, a date input (`type="date"`, min/max the year) defaulting to the selected day: when changed away from the event's days, the grid shows `candidatesFor(..., day)` and the heading reads "Footage from <date>".

- [ ] **Step 4: Run the tests and the full suite**

Run: `npx vitest run`
Expected: all pass.

- [ ] **Step 5: Commit**

```bash
git add src/shared src/reel/Reel.tsx src/picker tests
git commit -m "picker: choose each festival day's clips, watch them large, and take footage from any day"
```

---

### Task 2: Paste and drop

**Files:**
- Create: `src/server/pasted.ts`, `src/ingest/importFile.ts` (makeItem and time rule moved out of `run.ts`)
- Modify: `src/ingest/run.ts`, `src/ingest/cli.ts`, `src/shared/schema.ts` (`timeSource` gains `"assigned"`), `src/server/app.ts`, `src/picker/api.ts`, `src/picker/EventPanel.tsx`, `src/picker/App.tsx`, `.gitignore`
- Test: `tests/server.test.ts`, `tests/ingest.test.ts`, new `tests/pasted.test.ts`

**Interfaces:**
- Consumes: `DayRef`, `toggleItem(..., at)` from Task 1.
- Produces:
  - `pastedDir(repoRoot: string, ws: Workspace): string` = `join(repoRoot, "pasted", sha1(resolve(ws.root)).slice(0, 12))`
  - `importFile(path: string, id: string, mtime: Date, config: Config, trips: Trip[], proxies: string, assign?: string /* day */): Promise<MediaItem>`; with `assign`, the item's time is that day 12:00 in `config.timezone` (with its offset) and `timeSource: "assigned"` unless the file has an `exif`, `video-meta` or `filename` time inside `config.year`
  - `runIngest(ws, opts & { extraFolders?: string[] })`; items with `timeSource: "assigned"` are never re-timed by `refreshed()`
  - `POST /api/upload?event=<id>&day=<YYYY-MM-DD>&name=<file name>`, body `application/octet-stream`; returns `{ media: MediaItem }`
  - `api.upload(file: Blob, name: string, event: string, day: string): Promise<{ media: MediaItem }>`

- [ ] **Step 1: Write the failing tests**

`tests/pasted.test.ts`: `"each workspace gets its own pasted folder under the repo"`: two workspace roots give two different dirs, both under `<repo>/pasted/`, 12 hex chars long.

`tests/server.test.ts` (ffmpeg needed for the import: `describe.skipIf(!hasFfmpeg)`; write a tiny PNG with ffmpeg in `beforeAll`):
- `"a pasted image is stored, imported on the square's day and listed in media.json"`: POST bytes for `Alpha` on `2026-03-13`; response `media.timeSource === "assigned"`, `nightDate(media.takenAt) === "2026-03-13"`; the file exists under the pasted dir with a name starting `2026-03-13-`; `GET /api/state` lists it.
- `"the same image pasted twice on one day is one item; on another day it is a second"`.
- `"uploads must be octet-stream"`: same request with `text/plain` → 415.
- Review Focus 3: `"bad uploads are refused and leave nothing behind"`: `.txt` name → 400 "Photos and videos only"; empty body → 400; unknown event → 404; day outside the event → 400; the pasted dir holds no new file after each.

`tests/ingest.test.ts`: `"an assigned item keeps its day through a re-import"`: run ingest with `extraFolders: [dir]` holding a file whose media.json entry is `assigned` to a fixed day; after `runIngest` the entry's `takenAt` and `timeSource` are unchanged.

- [ ] **Step 2: Run them to verify they fail**

Run: `npx vitest run tests/pasted.test.ts tests/server.test.ts tests/ingest.test.ts`
Expected: FAIL (no `pastedDir`, no upload route, 404).

- [ ] **Step 3: Implement**

- `.gitignore`: add `pasted/`.
- Move `makeItem`/`timeOf` into `src/ingest/importFile.ts` as `importFile`; `run.ts` imports it and reads `[...config.media, ...(opts.extraFolders ?? [])]`.
- `cli.ts` (ingest) passes `extraFolders: [pastedDir(repoRoot, ws)]` when it exists; the server's `cli.ts` passes the same dir to `createApp` via a new `AppOptions.pastedDir?: string` (tests pass a temp dir).
- Upload route: allow `application/octet-stream` for this path only in the content-type guard; validate name extension against the import's supported list, event id against the state's resolved events and day against its range; stream the body to `<dir>/.upload-<pid>-<n>.tmp` while hashing (sha1), refuse empty, rename to `<day>-<hash16><ext>` (reuse if it exists), `importFile(..., assign = day)`, merge into `media.json` by id with `writeJsonAtomic`, respond `{ media }`. On any failure remove the temp file.
- Picker: in `EventPanel`, a `paste` listener on `window` (skipped when the target is an input or textarea) takes the first `image/*` clipboard item; a `drop` handler on the panel takes all dropped files. Each is uploaded with the open event and selected day, then `save((p) => toggleItem(p, r, media.id, at))`. While uploading, show "Adding 2 files…"; on error, the error line. Items whose night is not the list's day show "filmed on another day".
- A short hint under the list: "Paste a copied photo (Ctrl+V) or drop files here to add them to this day."

- [ ] **Step 4: Run the tests and the full suite**

Run: `npx vitest run`
Expected: all pass (ffmpeg tests run here, ffmpeg is installed).

- [ ] **Step 5: Commit**

```bash
git add .gitignore src tests
git commit -m "picker: paste a copied photo or drop files onto a square; kept in a gitignored folder per workspace"
```

---

### Task 3: Names by kind

**Files:**
- Modify: `src/shared/schema.ts` (Picks), `src/shared/resolve.ts`, `src/shared/picksOps.ts`, `src/picker/App.tsx`, `src/picker/EventPanel.tsx`
- Create: `src/picker/names.ts`, `src/picker/NamesBar.tsx`
- Test: `tests/resolve.test.ts`, `tests/picksOps.test.ts`, new `tests/names.test.ts`

**Interfaces:**
- Produces:
  - `Picks.names?: { kinds: "all" | string[] }`
  - `ResolvedEvent.named: "own" | "kind" | "auto" | "no"` (why `feature` is what it is)
  - `setNames(picks, names: Picks["names"] | undefined): Picks`; `followNames(picks, r): Picks` (removes the event's own `feature`)
  - `namedFit(state: State): { named: number; fit: number }` in `src/picker/names.ts`, `fit` = `buildStoryboard(state.resolved, state.cells, state.config).captions.length`

- [ ] **Step 1: Write the failing tests**

`tests/resolve.test.ts`:
- `"with names set to concerts, concerts are named and others are not"`; `named === "kind"` / `"no"`.
- `"an event's own tick wins over the kind rule both ways"`.
- `"with names set, nothing is auto-named"`: no kinds match → no event featured (the 8-event fallback is off).
- Review Focus 1: `"without names, the 8 with the most footage are still named"` (existing behaviour, `named === "auto"`).
- `"all names every event"`.

`tests/picksOps.test.ts`: `followNames` removes `feature` and nothing else; `setNames(p, undefined)` removes the key.

`tests/names.test.ts`: with 30 invented weekly events all named, `fit < named` and `fit` equals the storyboard's caption count.

- [ ] **Step 2: Run them to verify they fail**

Run: `npx vitest run tests/resolve.test.ts tests/picksOps.test.ts tests/names.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement**

- Schema: `names: z.object({ kinds: z.union([z.literal("all"), z.array(z.string())]) }).optional()`.
- `resolvePicks`: `own?.feature !== undefined` → `own`; else if `picks.names` → kind rule; the auto-8 fallback runs only when `picks.names` is absent and nothing is featured.
- `NamesBar` above the grid: "Names in the fly-over:" then an "All" toggle and one toggle per kind present in the year's events (label = kind), then "N named · about M fit" (muted; in amber when `named > fit`, with "only one name per week shows, and names that come too close together are dropped" as a title tooltip). A "Choose one by one" link clears `names`.
- `EventPanel` checkbox: label stays "Show its name in the fly-over"; when `r.named === "own"` and `names` is set, a small "Follow the kinds" button calls `followNames`.

- [ ] **Step 4: Run the tests and the full suite**

Run: `npx vitest run`
Expected: all pass.

- [ ] **Step 5: Commit**

```bash
git add src tests
git commit -m "picker: choose which kinds of event are named in the fly-over, and see how many fit"
```

---

### Task 4: Bed folders

**Files:**
- Modify: `src/shared/schema.ts` (Picks.bed, BedItem), `src/shared/bed.ts`, `src/server/state.ts` (ReelData), `src/server/app.ts`, `src/reel/Reel.tsx`, `src/reel/FootageBed.tsx`, `src/picker/api.ts`, `src/picker/App.tsx`
- Create: `src/server/bedScan.ts`, `src/picker/Background.tsx`
- Test: `tests/bed.test.ts`, `tests/server.test.ts`, new `tests/bedScan.test.ts`

**Interfaces:**
- Consumes: `importFile`'s time reading (Task 2) for dates; `thumbArgs` from `src/ingest/ffmpegArgs.ts`.
- Produces:
  - `Picks.bed?: { folders: string[]; seed: number }`
  - `BedItem = { id: string; path: string; folder: string; type: "photo" | "video"; day?: string; thumb: string }` (`day` absent when the only time is the file date), stored in workspace `bed.json`
  - `scanBed(ws: Workspace, folders: string[], opts?: { signal?: AbortSignal; log?: (l: string) => void }): Promise<{ items: BedItem[]; missing: string[] }>`; reuses `media.json` items by path (their thumb and day), else makes `proxies/bed-<id>/thumb.jpg`
  - `bedFootage(pool: { id: string; day?: string }[], cells: GridCell[], seed: number): string[][]`: per week row, pool ordered by days from the week's middle day (undated last), the 24 nearest shuffled with a seeded PRNG (`mulberry32(seed * 1000 + row)`), first 12 kept
  - `ReelData.bedSeed: number` (`picks.bed?.seed ?? 0`) and `ReelData.bed?: Record<string, { day?: string; thumb: string }>`: present only when `picks.bed.folders` is non-empty and the pool (in-year or undated, not hidden) is non-empty
  - `GET /api/bed` → `{ items: BedItem[]; missing: string[]; scanning: boolean }`; `POST /api/bed/scan` starts a scan of `picks.bed.folders`
  - `GET /bed/:id/thumb` serves bed-only stills

- [ ] **Step 1: Write the failing tests**

`tests/bed.test.ts`:
- `"bed footage is nearest in date first"`: pool of 30 invented items across the year; each week's list contains only items from among the 24 nearest to it.
- Review Focus 5: `"the same seed gives the same bed; another seed changes it"`.
- `"undated footage only fills weeks with nothing dated near"`: pool of 30 dated in June plus 5 undated; a June week has no undated items, and with only undated items every week gets them.

`tests/bedScan.test.ts` (`describe.skipIf(!hasFfmpeg)`, demo media via `prepareDemoWorkspace`):
- `"a bed folder gets one still per file, reusing imported ones"`.
- `"a file dated only by its file has no day"`.
- Review Focus 4: `"an unplugged folder keeps its stills and is reported missing"`: second scan with the folder renamed away keeps the items and returns it in `missing`.

`tests/server.test.ts`:
- `"with bed folders, the reel's bed holds only this year's footage from them"`: bed.json fixture with an in-year item, a last-year item, an undated item and a hidden one; `picks.bed.folders` set; `/api/reel` `bed` has the in-year and undated ids only.
- `"without bed folders, the reel has no bed list"` (falls back to today's bed).

- [ ] **Step 2: Run them to verify they fail**

Run: `npx vitest run tests/bed.test.ts tests/bedScan.test.ts tests/server.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement**

- `Reel.tsx`: `footage = data.bed ? bedFootage(entries of data.bed, data.cells, data.bedSeed) : weekFootage(data.media, data.cells)`. `FootageBed` takes a `thumbOf: (id) => string` that looks in `data.bed` first, then `data.media`.
- Server: scans run one at a time; `GET /api/state` starts a scan in the background when folders are set (new files only); `PUT /api/picks` starts one when the folder list changed. Missing folders keep their previous `bed.json` items.
- `Background` panel below the tray: heading "Background", one line per folder with its photo and video counts and "not found" or "reading stills…" status, a Remove button; a path field with Add (the server answers with "not found" for paths that do not exist); a Shuffle button (`seed = Math.floor(Math.random() * 1e9)`); a strip of the first six tiles of four weeks spread over the year, computed with `bedFootage`. With no folders: "The background uses footage from around each week. Add folders to choose what it shows." With folders but nothing usable: "Nothing from this year in these folders yet, so the background uses footage from around each week."
- Update `.claude/skills/reel-style/SKILL.md`'s bed row to mention bed folders and Shuffle.

- [ ] **Step 4: Run the tests and the full suite**

Run: `npx vitest run`
Expected: all pass.

- [ ] **Step 5: Commit**

```bash
git add src tests .claude/skills/reel-style/SKILL.md
git commit -m "picker: choose folders for the background bed and shuffle it"
```
