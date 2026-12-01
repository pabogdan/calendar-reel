# Calendar Reel Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A public repo that turns one year of events plus a person's photo and video folders into a vertical year-in-review reel, with a local picker for choosing footage per event and one-click re-rendering.

**Architecture:** A TypeScript app in one package. `ingest` scans media folders into `media.json` and makes proxies with ffmpeg. Pure modules in `src/shared` match footage to events, fill in suggestions, lay out the grid and build the storyboard. A local Express server serves workspace data and media to two front ends: a Vite/React picker that edits `picks.json`, and a Remotion composition that renders the reel using CSS 3D transforms. All personal data lives in a workspace folder outside the repo.

**Tech Stack:** Node 20+, TypeScript (ESM), Remotion 4 (`remotion`, `@remotion/cli`, `@remotion/bundler`, `@remotion/renderer`), React, Vite, Express 5, zod 3 with zod-to-json-schema, luxon, exifr, vitest, ffmpeg/ffprobe on PATH.

**Spec:** `docs/superpowers/specs/2026-12-01-calendar-reel-design.md`

## Global Constraints

- Node 20 or later; ffmpeg and ffprobe on PATH; Windows, macOS and Linux.
- Output 1080x1920, 30 fps, H.264 MP4, silent. Maximum length from `maxSeconds`, default 35.
- Text and key content stay out of the top 250 px and bottom 350 px.
- `nightEndsAt` default 6: footage before 06:00 belongs to the previous day.
- No money fields anywhere: schemas strip unknown keys, so an imported `ticket_cost` disappears.
- No personal data in the repo: tests and the demo use invented events, invented dates and generated media. The workspace path lives only in the gitignored `reel.local.json`.
- The server binds 127.0.0.1 only. Default port 5170.
- ffmpeg is always called with an argument array, never a shell string.
- Atomic writes for every workspace JSON file (write a temporary file, then rename).
- Licence: MIT for this repo. The README states Remotion's licence terms (free for individuals and companies of up to three people).

## Review Focus

- An interrupted ingest of a large folder (tens of GB): re-running resumes where it stopped, and `media.json` is never left half-written. Test in Task 5.
- Phone videos stored landscape with rotation metadata: proxies and reported width and height are upright. Test in Task 5.
- Paths with spaces, commas and non-ASCII letters (`Concerts, festivals/Týr`): ingest, proxies and media URLs work. Test in Task 5 (ffmpeg args) and Task 9 (URLs by id, not path).
- Files with no usable date (forwarded or downloaded copies): they get `timeSource: "file-date"`, and the picker shows that source so they are not trusted silently. Test in Task 3.
- `picks.json` naming media or events that no longer exist (deleted, renamed, or hidden): the reel and the picker skip them with a warning instead of crashing. Test in Task 6.

---

## File Structure

```
package.json, tsconfig.json, vitest.config.ts, remotion.config.ts, vite.config.ts, .gitignore, LICENSE, README.md
schema/*.schema.json                 generated from src/shared/schema.ts
src/shared/schema.ts                 zod schemas and types for all data files
src/shared/workspace.ts              find the workspace, read and write its files
src/shared/dates.ts                  local dates, night dates, day arithmetic
src/shared/grid.ts                   cell position of a date, rows in a year
src/shared/match.ts                  footage to events
src/shared/resolve.ts                picks plus suggestions, warnings
src/shared/picksOps.ts               edits the picker makes to picks
src/shared/cells.ts                  the grid cells for a year, with kinds and trips
src/shared/outline.ts                outline segments around trips
src/shared/stats.ts                  closing counts and text
src/shared/storyboard.ts             shots and captions
src/shared/camera.ts                 camera at a frame, CSS transform, visible rows, strip size
src/ingest/time.ts                   capture time of one file
src/ingest/probe.ts                  ffprobe and exifr
src/ingest/ffmpegArgs.ts             proxy, thumbnail and poster arguments
src/ingest/run.ts                    scan, probe, make proxies, save
src/ingest/cli.ts                    npm run ingest
src/server/app.ts                    Express app: state, picks, media, reel data, render jobs
src/server/render.ts                 bundle and render with Remotion
src/server/cli.ts                    npm run picker | studio | render
src/ui/Grid.tsx                      the grid, shared by picker and reel
src/reel/index.ts, Root.tsx          Remotion entry and composition
src/reel/Reel.tsx, SquareMedia.tsx, Opening.tsx, Caption.tsx, Closing.tsx
src/picker/index.html, main.tsx, App.tsx, api.ts, EventPanel.tsx, Trimmer.tsx, UnmatchedTray.tsx
examples/demo/events.json, trips.json, reel.config.json, picks.json, make-media.ts
.claude/skills/reel-setup, reel-import-events, reel-style, reel-render, reel-privacy (SKILL.md each)
tests/*.test.ts
```

---

### Task 1: Project, schemas and workspace files

**Files:**
- Create: `package.json`, `tsconfig.json`, `vitest.config.ts`, `.gitignore`, `LICENSE`, `src/shared/schema.ts`, `src/shared/workspace.ts`, `src/tools/gen-schema.ts`
- Test: `tests/schema.test.ts`, `tests/workspace.test.ts`

**Interfaces:**
- Produces (schema.ts, each a zod schema plus `type X = z.infer<...>`):
  - `Config`: `media: string[]`, `timezone: string`, `nightEndsAt: number` (0 to 23, default 6), `kinds: Record<string,string>` (default `{concert:"#3987e5", festival:"#d95926", comedy:"#199e70", other:"#c98500"}`), `year: number`, `until?: string` (YYYY-MM-DD), `title?: string`, `closing?: string`, `tempo?: {bpm: number, offset: number}`, `maxSeconds: number` (default 35), `captions: boolean` (default true), `output: {width, height, fps}` (default 1080, 1920, 30).
  - `Event`: `id: string`, `date: string`, `until?: string`, `name: string`, `kind: string`, `venue?: string`, `city?: string`. `parseEvents(raw: unknown): Event[]` fills a missing `id` with `eventId(e)` = `${date}-${slug(name)}`.
  - `Trip`: `from: string`, `to: string`, `label?: string`, `kind: "work"|"fun"|"other"`, `timezone?: string`.
  - `MediaItem`: `id`, `path`, `folder` (name of the containing folder), `type: "photo"|"video"`, `takenAt: string` (ISO with offset), `timeSource: "exif"|"video-meta"|"filename"|"file-date"`, `width`, `height`, `rotation: 0|90|180|270`, `duration?: number`, `files: {large?: string, small?: string, thumb: string, posters: string[]}` (paths relative to `<workspace>/proxies`).
  - `ItemRef`: `{media: string, in?: number, out?: number}`.
  - `Picks`: `opening?: ItemRef`, `events: Record<string, {items: ItemRef[], cover?: string, feature?: boolean}>`, `hidden: string[]`, `added: Event[]`. An event present in `events` counts as reviewed.
- Produces (workspace.ts): `type Workspace = {root: string}`; `findWorkspace(repoRoot: string): Workspace` (uses the `REEL_WORKSPACE` environment variable when set, else reads `reel.local.json`; throws with a message naming the file when neither exists); `readJson<T>(ws, name, schema, fallback?): T`; `writeJsonAtomic(ws, name, value): void`.

- [ ] **Step 1: Scaffold.** `npm init`, `"type": "module"`, strict tsconfig with `jsx: react-jsx`, install the stack above, scripts `test` (`vitest run`) and `schema` (`tsx src/tools/gen-schema.ts`). `.gitignore`: `node_modules`, `dist`, `out`, `reel.local.json`, `examples/demo/workspace`. MIT `LICENSE`. `git init`.

- [ ] **Step 2: Write the failing tests**

```ts
test("an event drops fields the schema does not know, such as prices", () => {
  const [e] = parseEvents([{ date: "2026-03-14", name: "Test Band", kind: "concert", ticket_cost: 40 }]);
  expect(e).not.toHaveProperty("ticket_cost");
  expect(e.id).toBe("2026-03-14-test-band");
});
test("config fills defaults", () => {
  const c = Config.parse({ media: ["x"], timezone: "Europe/Amsterdam", year: 2026 });
  expect(c.nightEndsAt).toBe(6); expect(c.maxSeconds).toBe(35); expect(c.output).toEqual({ width: 1080, height: 1920, fps: 30 });
});
test("picks with an unknown trip kind or a negative trim are rejected", () => { /* Trip kind "holiday" and ItemRef in: -1 both fail */ });
test("findWorkspace explains a missing reel.local.json", () => { expect(() => findWorkspace(tmp)).toThrow(/reel.local.json/); });
test("REEL_WORKSPACE wins over reel.local.json", () => { /* both set to different folders; env one is returned */ });
test("writeJsonAtomic leaves the old file intact when serialising fails", () => { /* value with a BigInt throws; old content unchanged, no .tmp left */ });
```

- [ ] **Step 3: Run** `npm test` — expect FAIL (modules missing).
- [ ] **Step 4: Implement** schema.ts, workspace.ts and gen-schema.ts (writes one JSON Schema per data file into `schema/`).
- [ ] **Step 5: Run** `npm test` then `npm run schema` — tests PASS, `schema/` has config, events, trips, media, picks.
- [ ] **Step 6: Commit** `feat: data schemas and workspace files`

### Task 2: Dates and grid positions

**Files:** Create `src/shared/dates.ts`, `src/shared/grid.ts`. Test `tests/dates.test.ts`, `tests/grid.test.ts`.

**Interfaces:**
- Produces: `localDate(iso: string): string` (the date in the ISO's own offset); `nightDate(iso: string, nightEndsAt: number): string`; `addDays(date: string, n: number): string`; `eachDay(from: string, to: string): string[]`.
- Produces: `cellOf(date: string, year: number): {row: number, col: number}` (Monday is col 0; row = floor((dayOfYear − 1 + weekday of 1 January) / 7)); `rowsInYear(year: number): number`.

- [ ] **Step 1: Write the failing tests**

```ts
expect(nightDate("2026-03-14T00:30:00+01:00", 6)).toBe("2026-03-13");
expect(nightDate("2026-03-14T05:59:00+01:00", 6)).toBe("2026-03-13");
expect(nightDate("2026-03-14T06:00:00+01:00", 6)).toBe("2026-03-14");
expect(nightDate("2026-01-01T02:00:00+01:00", 6)).toBe("2025-12-31");
expect(cellOf("2026-01-01", 2026)).toEqual({ row: 0, col: 3 });   // a Thursday
expect(cellOf("2026-01-05", 2026)).toEqual({ row: 1, col: 0 });
expect(cellOf("2026-12-31", 2026)).toEqual({ row: 52, col: 3 });
expect(rowsInYear(2026)).toBe(53);
expect(eachDay("2026-07-02", "2026-07-05")).toHaveLength(4);
```

- [ ] **Step 2: Run** — FAIL. **Step 3: Implement** with plain date arithmetic on `YYYY-MM-DD` strings (UTC `Date` internally, no time zones). **Step 4: Run** — PASS. **Step 5: Commit** `feat: dates and grid positions`

### Task 3: Capture time of a file

**Files:** Create `src/ingest/time.ts`. Test `tests/time.test.ts`.

**Interfaces:**
- Produces: `resolveTakenAt(input: {exif?: {DateTimeOriginal?: string, OffsetTimeOriginal?: string}, videoCreationTime?: string, fileName: string, fileMtime: Date}, timezone: string, trips: Trip[]): {takenAt: string, timeSource: MediaItem["timeSource"]}`.
- Order: EXIF with offset → EXIF without offset (wall clock in the zone for that date) → video `creation_time` (UTC, shown in the zone) → file name timestamp (`YYYYMMDD_HHMMSS`, optionally after `IMG_`, `VID_`, `PXL_` or similar prefixes) → file mtime. The zone is the trip's `timezone` when the date falls inside a trip that has one, else `timezone`. Use luxon.

- [ ] **Step 1: Write the failing tests** (all values invented)

```ts
const AMS = "Europe/Amsterdam";
expect(resolveTakenAt({ exif: { DateTimeOriginal: "2026:07:04 21:30:15", OffsetTimeOriginal: "+02:00" }, fileName: "a.jpg", fileMtime: d }, AMS, []))
  .toEqual({ takenAt: "2026-07-04T21:30:15.000+02:00", timeSource: "exif" });
expect(resolveTakenAt({ videoCreationTime: "2026-02-20T19:08:11.000000Z", fileName: "b.mp4", fileMtime: d }, AMS, []))
  .toEqual({ takenAt: "2026-02-20T20:08:11.000+01:00", timeSource: "video-meta" });
expect(resolveTakenAt({ fileName: "20260806_092830.jpg", fileMtime: d }, AMS, []).takenAt).toBe("2026-08-06T09:28:30.000+02:00");
expect(resolveTakenAt({ fileName: "IMG_20200212_165407.jpg", fileMtime: d }, AMS, []).timeSource).toBe("filename");
const trip = { from: "2026-04-10", to: "2026-04-14", kind: "fun", timezone: "Asia/Tokyo" } as const;
expect(resolveTakenAt({ videoCreationTime: "2026-04-11T14:00:00Z", fileName: "c.mp4", fileMtime: d }, AMS, [trip]).takenAt)
  .toBe("2026-04-11T23:00:00.000+09:00");
expect(resolveTakenAt({ fileName: "forwarded.jpg", fileMtime: new Date("2026-05-01T10:00:00Z") }, AMS, []).timeSource).toBe("file-date");
```

- [ ] **Step 2: Run** — FAIL. **Step 3: Implement.** **Step 4: Run** — PASS. **Step 5: Commit** `feat: capture time from exif, video metadata, file name or file date`

### Task 4: Matching footage to events

**Files:** Create `src/shared/match.ts`. Test `tests/match.test.ts`.

**Interfaces:**
- Consumes: `nightDate` (Task 2), `Event`, `MediaItem`, `Config`.
- Produces: `type MatchResult = {byEvent: Record<string, string[]>, unmatched: string[]}`; `matchMedia(events: Event[], media: MediaItem[], config: Config): MatchResult`. Only items whose night date is in `config.year` take part. An item belongs to every event whose `date..until` contains its night date; when there are several, pick the one whose name shares a word (3+ letters, case-insensitive) with the item's `folder`, else the earliest-listed. Ids in each list are sorted by `takenAt`.

- [ ] **Step 1: Write the failing tests**: a 00:30 item lands on the previous day's event; a festival `2026-07-02..07-05` takes an item at `2026-07-06T03:00` (night of the 5th); two events on one date, item in folder `Club Night pics`, goes to "Club Night"; an item on a day without events is in `unmatched`; an item from 2025 is in neither list; lists are in time order.
- [ ] **Step 2: Run** — FAIL. **Step 3: Implement.** **Step 4: Run** — PASS. **Step 5: Commit** `feat: match footage to events`

### Task 5: Ingest with proxies, plus the demo media generator

**Files:** Create `src/ingest/probe.ts`, `src/ingest/ffmpegArgs.ts`, `src/ingest/run.ts`, `src/ingest/cli.ts`, `examples/demo/make-media.ts`, `examples/demo/{events,trips,reel.config,picks}.json`. Test `tests/ffmpegArgs.test.ts`, `tests/ingest.test.ts`.

**Interfaces:**
- Consumes: `resolveTakenAt` (Task 3), schemas and `writeJsonAtomic` (Task 1).
- Produces: `probe(path: string): Promise<{type, width, height, rotation, duration?, exif?, videoCreationTime?}>` with width and height already upright (swapped for 90 and 270).
- Produces: `videoProxyArgs(input: string, output: string, longSide: number): string[]` (no audio, H.264, yuv420p, `+faststart`, scaled so the long side is `longSide`, ffmpeg's default autorotation left on); `thumbArgs(input, output, size=256)`; `posterArgs(input, outputPattern, count=3, duration)`. Sizes: large 720, small 240; photos get `large.jpg` (1080 long side) and `thumb.jpg`.
- Produces: `runIngest(ws: Workspace, opts: {concurrency?: number, log?: (s: string) => void}): Promise<{added: number, kept: number, skipped: {path: string, reason: string}[]}>`. Scans `config.media` recursively for jpg, jpeg, png, heic, mp4, mov (other extensions are counted as skipped with reason "unsupported type"). Item id = first 16 hex chars of sha1 of `path|size|mtimeMs`. Proxies go to `<workspace>/proxies/<id>/`. Saves `media.json` atomically after every 20 items and at the end. A HEIC file that ffmpeg cannot decode is skipped with reason "HEIC not readable by this ffmpeg; export it as JPEG".
- Produces: `makeDemoMedia(dir: string): Promise<void>`: about 12 short clips (`testsrc2` with the date drawn on, `-metadata creation_time=...Z`), 8 stills named `YYYYMMDD_HHMMSS.jpg`, one clip stored landscape with rotation 90, and one folder name with a comma and a non-ASCII letter. All dates invented, in 2026 and matching `examples/demo/events.json` (10 invented events of mixed kinds, one 3-day festival, one with no footage) and `trips.json` (one trip with `timezone`).
- `npm run ingest` runs `runIngest` on the workspace from `reel.local.json` and prints the report.

- [ ] **Step 1: Write the failing tests**

```ts
test("ffmpeg arguments keep a path with spaces, commas and accents as one argument", () => {
  const args = videoProxyArgs("C:/Photos/Concerts, festivals/Týr/clip 1.mp4", "out.mp4", 240);
  expect(args).toContain("C:/Photos/Concerts, festivals/Týr/clip 1.mp4"); expect(args).toContain("-an");
});
// ingest.test.ts (skipped when ffprobe is not on PATH), on a temp workspace filled by makeDemoMedia:
test("ingest reads every demo file and makes proxies", ...)          // added == file count; every item has files.thumb on disk
test("a rotated clip is reported and proxied upright", ...)            // width < height for the item and for its small proxy (ffprobe)
test("a second run keeps everything and does no work", ...)            // added 0, kept == previous added
test("an interrupted run resumes", ...)                                // abort via log callback after 5 items; media.json parses; rerun adds the rest
test("an unsupported file is listed as skipped, not fatal", ...)       // a .txt in the folder
```

- [ ] **Step 2: Run** — FAIL. **Step 3: Implement** (spawn ffmpeg/ffprobe with argument arrays; a small worker pool of size `concurrency`, default 3). **Step 4: Run** — PASS. **Step 5: Commit** `feat: ingest media with proxies; demo media generator`

### Task 6: Resolving picks, editing picks, and stats

**Files:** Create `src/shared/resolve.ts`, `src/shared/picksOps.ts`, `src/shared/stats.ts`. Test `tests/resolve.test.ts`, `tests/picksOps.test.ts`, `tests/stats.test.ts`.

**Interfaces:**
- Consumes: `MatchResult` (Task 4), schemas.
- Produces: `type ResolvedEvent = {event: Event, items: ItemRef[], cover?: string, feature: boolean, reviewed: boolean}`; `type Resolved = {events: ResolvedEvent[], opening?: ItemRef & {eventId: string}, warnings: string[]}`; `resolvePicks(events: Event[], media: MediaItem[], picks: Picks, matched: MatchResult, config: Config): Resolved`.
  - Events are `events` plus `picks.added`, only those in `config.year` and on or before `config.until`, sorted by date.
  - Reviewed event (present in `picks.events`): its items, minus any whose media is missing or hidden (one warning each).
  - Unreviewed: matched items minus hidden; cover = first photo, else first video.
  - If no event anywhere has `feature: true`, the 8 events with the most items are featured (ties: earlier date). Otherwise only explicit features.
  - Opening: `picks.opening` if its media exists and is not hidden (warning otherwise), else the longest video among featured events, else none.
- Produces (picksOps.ts, each returns a new `Picks`): `toggleItem(picks, resolvedEvent, mediaId)` (the first edit of an unreviewed event copies its suggested items and cover into `picks.events` first); `moveItem(picks, eventId, from, to)`; `setTrim(picks, eventId, mediaId, inS, outS, duration)` (clamped to 0..duration, at least 0.5 s long); `setCover`; `setFeature(picks, eventId, on)`; `setOpening(picks, ref | undefined)`; `hideMedia(picks, mediaId)` (also removes it from every event and from the opening); `addEvent(picks, event)`.
- Produces (stats.ts): `yearStats(resolved: Resolved, trips: Trip[], config: Config): {events: number, festivalDays: number, daysAbroad: number, trips: number}` (counts up to `until`); `closingText(stats, config): string` = `config.closing` or `"{year} · {events} events · {festivalDays} festival days · {daysAbroad} days abroad"` with zero parts left out.

- [ ] **Step 1: Write the failing tests**: picks naming a deleted media id and a removed event id resolve without throwing and produce warnings; hidden media is gone from suggestions, reviewed items and the opening; with no explicit features the top 8 by item count are featured; one explicit feature switches automatic featuring off; the default opening is the longest featured video; the first `toggleItem` on an unreviewed event keeps the other suggestions; `setTrim(…, 4.8, 9, 5)` gives `in 4.5, out 5`; `closingText` for `{events: 12, festivalDays: 0, daysAbroad: 9}` in 2026 is `"2026 · 12 events · 9 days abroad"`; events after `until` are not counted.
- [ ] **Step 2: Run** — FAIL. **Step 3: Implement.** **Step 4: Run** — PASS. **Step 5: Commit** `feat: resolve picks with suggestions; pick edits; year stats`

### Task 7: Grid cells and trip outlines

**Files:** Create `src/shared/cells.ts`, `src/shared/outline.ts`, `src/ui/Grid.tsx`. Test `tests/cells.test.ts`, `tests/outline.test.ts`, `tests/grid-ui.test.tsx`.

**Interfaces:**
- Consumes: `cellOf`, `rowsInYear`, `eachDay` (Task 2), `Resolved` (Task 6).
- Produces: `type GridCell = {date: string, row: number, col: number, eventIds: string[], color?: string, trip?: {kind: Trip["kind"], key: string}, today: boolean}`; `buildCells(year: number, resolved: Resolved, trips: Trip[], config: Config, today: string): GridCell[]` (one per day; `color` from the first event's kind via `config.kinds`, falling back to `kinds.other`; `key` identifies the trip).
- Produces: `outlineSegments(cells: GridCell[]): {kind: Trip["kind"], d: string}[]`: for each trip, an SVG path through the gaps around its days, drawing a side only where the neighbouring day (row ± 1 within the week, col ± 1 via ± 7 days) is not in the same trip. Coordinates in cell units: a cell spans `[col, col+1] × [row, row+1]`.
- Produces: `Grid` React component: `{cells: GridCell[], cellPx: number, gapPx: number, renderSquare: (cell: GridCell, sizePx: number) => ReactNode, outlines?: boolean}`: absolutely positioned squares with rounded corners, trip tint (semi-transparent kind colour), outline SVG on top, a light ring on `today`. Pure DOM, no Remotion imports, so the picker can use it.

- [ ] **Step 1: Write the failing tests**: 2026 gives 365 cells and the last is row 52; a day with two events lists both ids and takes the first one's colour; an unknown kind gets `kinds.other`; a 3-day trip in one week column has 8 outline sides, a 1-day trip 4, two adjacent trips draw the side between them; `renderToStaticMarkup(<Grid …/>)` has 365 squares and one today ring.
- [ ] **Step 2: Run** — FAIL. **Step 3: Implement.** **Step 4: Run** — PASS. **Step 5: Commit** `feat: grid cells, trip outlines, shared grid component`

### Task 8: Storyboard and camera

**Files:** Create `src/shared/storyboard.ts`, `src/shared/camera.ts`. Test `tests/storyboard.test.ts`, `tests/camera.test.ts`.

**Interfaces:**
- Consumes: `Resolved` (Task 6), `GridCell` (Task 7), `Config`.
- Produces: `type Camera = {row: number, col: number, rowsVisible: number, tilt: number}` (tilt in degrees, 0 = from above); `type Shot = {type: "opening"|"pullback"|"flyover"|"fade"|"strip", start: number, frames: number, keys: {frame: number, camera: Camera}[]}` (frames relative to the shot); `type Caption = {start: number, frames: number, text: string}`; `type Storyboard = {fps: number, totalFrames: number, rows: number, shots: Shot[], captions: Caption[]}`.
- Produces: `buildStoryboard(resolved: Resolved, cells: GridCell[], config: Config): Storyboard`. Shot lengths at 30 fps: opening 60, pullback 75, fade 15, strip 120 frames; the flyover takes the rest of `maxSeconds × fps`, at least 15 s (if lingers would push it under, lingers shrink evenly). Flyover: tilt 65, `rowsVisible` 6, row goes from 0 to `rows − 1`, holding for 24 frames on the row of each featured event (caption shown during the hold, if `captions`). Pullback ends at `{row: 0, col: 3, rowsVisible: 6, tilt: 65}` and starts on the opening's cell with `rowsVisible` 0.15. Strip: tilt 0, row `rows / 2`, all rows visible. Without an opening there is no opening or pullback shot; the reel starts with the flyover. With `tempo`, every shot's start is moved to the nearest beat frame `round((offset + k·60/bpm)·fps)`, keeping order and the total.
- Produces (camera.ts): `cameraAt(sb: Storyboard, frame: number): Camera & {shot: Shot["type"], fade: number}` (smooth ease between keys; `fade` is the black overlay: 0→1 across the fade shot, 1→0 over the first 10 frames of the strip, otherwise 0); `cameraTransform(cam: Camera, view: {width: number, height: number}, cellPx: number): string` (a CSS transform for the grid container: perspective, rotateX(tilt), translate so `row` sits at the lower third when tilted and centred when flat); `visibleRows(cam: Camera, rows: number): [number, number]`; `stripCellPx(rows: number, view = {width: 1080, height: 1920}, safe = {top: 250, bottom: 350}): number`.

- [ ] **Step 1: Write the failing tests**

```ts
test("a full storyboard is exactly maxSeconds long", () => { expect(sb.totalFrames).toBe(35 * 30); });
test("shots come in the agreed order", () => { expect(sb.shots.map(s => s.type)).toEqual(["opening","pullback","flyover","fade","strip"]); });
test("the flyover runs over every week at 65 degrees", ...);   // first key row 0, last key row 52, tilt 65
test("each featured event gets a 24-frame hold and a caption", ...);
test("thirty featured events still fit", ...);                 // totalFrames 1050, flyover ≥ 450 frames
test("without an opening the reel starts with the flyover", ...);
test("at 120 bpm every shot starts on a beat", ...);           // start % 15 === 0
expect(stripCellPx(53)).toBe(24);
test("the fade is fully black at the end of the fade shot and clear 10 frames into the strip", ...);
test("visibleRows includes the camera row and nothing more than 2 rows behind it", ...);
```

- [ ] **Step 2: Run** — FAIL. **Step 3: Implement.** **Step 4: Run** — PASS. **Step 5: Commit** `feat: storyboard and camera`

### Task 9: Local server

**Files:** Create `src/server/app.ts`, `src/server/render.ts`, `src/server/cli.ts`. Test `tests/server.test.ts`.

**Interfaces:**
- Consumes: everything in `src/shared`, `Workspace`.
- Produces: `createApp(ws: Workspace, opts: {publicUrl: string, today?: string}): express.Express` with:
  - `GET /api/state` → `{config, events, trips, media (this year only), matched, picks, resolved, cells, warnings}`.
  - `PUT /api/picks` → validates with `Picks`; 400 with the zod message and the file untouched when invalid; else writes atomically and returns the new state.
  - `GET /media/:id/:variant` (`large`, `small`, `thumb`, `poster-1`…) → the proxy file, Range requests supported, `Access-Control-Allow-Origin: *`; 404 for unknown ids or variants. Never takes a path from the URL.
  - `GET /api/reel` → `{config, cells, resolved, storyboard, media: Record<id, {type, duration?, small?, large?, thumb}>}` with absolute URLs built from `publicUrl`.
  - `POST /api/render` → starts one render (409 if one is running); `GET /api/render` → `{state: "idle"|"running"|"done"|"failed", progress: number, output?: string, error?: string}`.
  - Serves the built picker from `dist/picker` at `/`.
- Produces (render.ts): `renderReel(opts: {dataUrl: string, outFile: string, onProgress: (p: number) => void}): Promise<string>` using `bundle({entryPoint: "src/reel/index.ts"})`, `selectComposition({id: "Reel", inputProps: {dataUrl}})`, `renderMedia({codec: "h264", muted: true, ...})`. Output `<workspace>/out/reel-<year>-<YYYYMMDD-HHmm>.mp4`.
- Produces (cli.ts): `npm run picker` (build the picker if needed, serve on 127.0.0.1:5170, open the browser); `npm run studio` (server plus `remotion studio`); `npm run render` (server, render, print the output path).

- [ ] **Step 1: Write the failing tests** (temp workspace with JSON fixtures and small fake proxy files): state lists only this year's media; invalid picks → 400 and file unchanged; valid picks → file written and `resolved` reflects them; `Range: bytes=0-9` → 206 with 10 bytes; `/media/..%2f..%2fpackage.json/large` → 404; `/api/reel` URLs start with `publicUrl` and use ids, not paths; a second `POST /api/render` while one runs → 409 (render function stubbed).
- [ ] **Step 2: Run** — FAIL. **Step 3: Implement.** **Step 4: Run** — PASS. **Step 5: Commit** `feat: local server for picker, media and renders`

### Task 10: The reel composition

**Files:** Create `remotion.config.ts`, `src/reel/index.ts`, `src/reel/Root.tsx`, `src/reel/Reel.tsx`, `src/reel/SquareMedia.tsx`, `src/reel/Opening.tsx`, `src/reel/Caption.tsx`, `src/reel/Closing.tsx`. Test `tests/reel.smoke.test.ts`.

**Interfaces:**
- Consumes: `/api/reel` payload (Task 9), `Grid` (Task 7), `cameraAt`, `cameraTransform`, `visibleRows`, `stripCellPx` (Task 8).
- Produces: composition `id="Reel"`, 1080x1920 at `config.output.fps`, `defaultProps = {dataUrl: "http://127.0.0.1:5170/api/reel"}`, `calculateMetadata` fetches `dataUrl` and returns `durationInFrames = storyboard.totalFrames` and the payload as props.
- `Reel`: black background; the grid container gets `cameraTransform(cameraAt(frame))`; `renderSquare` returns `SquareMedia` for cells with items on visible rows and the kind colour otherwise; `Opening` plays the opening item's large proxy full screen during the opening shot and scales into its square during the pullback; `Caption` shows captions inside the safe area; the fade overlay; `Closing` shows `closingText` beside or below the strip.
- `SquareMedia({items, media, frame, sizePx})`: cycles items, photos 30 frames each, videos `out − in` seconds (at most 3 s) from the small proxy via `OffthreadVideo`, muted, trimmed to in and out; object-fit cover.

- [ ] **Step 1: Write the failing smoke test** (skipped without ffmpeg): build the demo workspace (`makeDemoMedia`, `runIngest`), start `createApp` on a free port, `renderStill` frames 30, 200, 700 and the last frame; each PNG exists, is 1080x1920, and frame 700 (flyover) is not uniformly black.
- [ ] **Step 2: Run** — FAIL. **Step 3: Implement.** **Step 4: Run** — PASS. **Step 5: Check by eye:** `npm run studio` on the demo; scrub opening → pullback (tilt rises to 65°) → flyover → fade → strip with squares playing. **Step 6: Commit** `feat: reel composition`

### Task 11: The picker

**Files:** Create `vite.config.ts`, `src/picker/index.html`, `main.tsx`, `App.tsx`, `api.ts`, `EventPanel.tsx`, `Trimmer.tsx`, `UnmatchedTray.tsx`. Test `tests/picker-api.test.ts`.

**Interfaces:**
- Consumes: `/api/state`, `PUT /api/picks`, `/media/...`, `/api/render` (Task 9); `Grid` (Task 7); every function in `picksOps.ts` (Task 6).
- Produces: `api.ts`: `getState(): Promise<State>`, `savePicks(p: Picks): Promise<State>`, `startRender()`, `renderStatus()`. Every edit runs a `picksOps` function and saves at once; a failed save shows the server's message and keeps the last saved state.
- Layout per the spec: grid on the left (covers as thumbnails, kind colour otherwise, a dot on featured events, a star on the opening's square, "not reviewed" squares slightly dimmed); event panel on the right (tabs when a day has two events; candidates with their `timeSource` shown when it is `file-date`; toggle "show a day either side"; click to add or remove, drag to reorder, trim on a scrubber for videos, set cover, feature, set as opening, hide); unmatched tray (make an event from this, hide); Preview button (opens Studio URL) and Render button with progress and a link to the output.

- [ ] **Step 1: Write the failing test** for `api.ts` against `createApp` (a save round-trip; a 400 surfaces the message).
- [ ] **Step 2: Run** — FAIL. **Step 3: Implement.** **Step 4: Run** — PASS. **Step 5: Check by hand on the demo:** feature an event, trim a clip, hide an item, set an opening, render; the new MP4 reflects each change. **Step 6: Commit** `feat: footage picker`

### Task 12: Skills, README and the demo command

**Files:** Create `.claude/skills/{reel-setup,reel-import-events,reel-style,reel-render,reel-privacy}/SKILL.md`, `README.md`; add `demo` script.

- [ ] **Step 1:** `npm run demo` = make demo media in `examples/demo/workspace`, copy the demo JSON files there, run ingest and render with `REEL_WORKSPACE` set to it (no `reel.local.json` needed).
- [ ] **Step 2: Run** `npm run demo` — Expected: prints an MP4 path; `ffprobe` shows 1080x1920, 30 fps, ≤ 35 s, no audio stream.
- [ ] **Step 3: Write the skills.** Setup: check Node ≥ 20 and ffmpeg, `npm install`, create the workspace and `reel.local.json`, import events, ingest, start the picker. Import: any source (CSV, calendar export, a pasted list, another tool's file) to `events.json`/`trips.json`, never keeping money fields. Style: where colours, shot lengths, captions and fonts live. Render: common failures (port in use, missing proxies, HEVC original without proxy). Privacy: never commit the workspace, hide people who did not agree, watch the render before posting.
- [ ] **Step 4: Write the README:** what it makes, quick start (`npm run demo`, then the setup skill), data files with links to `schema/`, Remotion licence note, privacy.
- [ ] **Step 5: Run** `npm test` and `npm run demo` — PASS. **Step 6: Commit** `docs: skills, README and demo`

### Task 13: The author's own data (in the author's private project, not this repo)

Done in the author's existing money project, following its own privacy rules (invented fixtures, privacy scan before commit).

- [ ] **Step 1: Failing tests** in that project for an exporter `reel-export --year 2026 --out <dir>`: writes `events.json` with only date, until, name, kind, venue and city; leaves out events not attended and events not bought yet; writes `trips.json` from the days-abroad list (country as label, purpose as kind, `other` when unset); no amount appears anywhere in the output.
- [ ] **Step 2: Implement, run tests, privacy scan, commit there.**
- [ ] **Step 3: Set up the author's workspace** on the large local disk: `reel.config.json` with the media folders, home time zone, `year: 2026`; trip time zones for trips in other zones; run the exporter into it; `npm run ingest`; open the picker. Nothing from this step is committed to the public repo.
