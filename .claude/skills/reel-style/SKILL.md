---
name: reel-style
description: Use when someone wants their reel to look or move differently - colours, how long each part lasts, the camera angle or speed, captions, closing text, fonts, cutting to the beat of a song.
---

# Changing the look

Change settings before code. Re-render after each change (`npm run render`, or the Render button) and look at the result; `npm run studio` lets you scrub through frames without rendering.

## Settings (workspace `reel.config.json`)

| Want | Setting |
|---|---|
| Different colours per kind | `kinds`: `{ "concert": "#hex", ... }` |
| Shorter or longer reel | `maxSeconds` (default 35); the fly-over takes up the difference |
| Cuts on the beat of a song | `tempo`: `{ "bpm": 128, "offset": 0.2 }` (offset = time of the first beat in seconds) |
| No event names during the fly-over | `captions: false` |
| A silent reel (the opening and dives are heard by default) | `sound: false` |
| Render on the processor instead of the graphics card | `gpu: false` |
| Own closing line | `closing`: replaces "2026 · 12 events · ..." |
| Small line above the year on the closing screen (none when unset) | `title` |
| Leave out the rest of the year | `until`: last day shown |

Which events get their name shown during the fly-over, which clip opens the reel (and, by its trim, how long it plays: 1 to 10 s, 2 s untrimmed), which clips the fly-over dives into ("Dive in here"; each adds its trim plus 2.4 s to the reel), and what plays in each square are chosen in the picker, not here.

## Code (when settings are not enough)

| Want | Where |
|---|---|
| Length of the untrimmed opening, pull-back, fade, final strip; a dive's way down and up (`diveIn`, `diveOut`); how early names come up and go (`captionLead`, `captionClear`) | `SECONDS` in `src/shared/storyboard.ts` |
| Tilt angle, rows in view, where the fly-over starts | `TILT`, `FLY_ROWS`, `FLY_START_ROW`, `OPEN_ROWS` in `src/shared/storyboard.ts` |
| Perspective strength, safe areas | `PERSPECTIVE`, `SAFE` in `src/shared/camera.ts` |
| How long photos and clips play in a square | `PHOTO_SECONDS`, `MAX_CLIP_SECONDS` in `src/reel/SquareMedia.tsx` |
| Where the closing strip sits and how much of the height it takes | `CLOSING` in `src/shared/camera.ts` |
| Fonts, caption and closing layout, how fast names fade, the name shown during a dive; the dark backing behind each name (`BACKING`) and its stripe in the kind's colour | `src/reel/Overlays.tsx` |
| Which counts the closing shows (events by kind, countries and their flags, footage, busiest month) | `closingText` in `src/shared/stats.ts`; `closing` in the config replaces them all |
| Trip flags: size and place | the `flags` block in `src/ui/Grid.tsx`; countries come from each trip's `label` (`src/shared/flags.ts`) |
| Footage bed under the calendar: curve, depth, how far it reaches, tile size | `BED` in `src/shared/bed.ts` |
| How see-through empty squares are in the reel (the picker keeps them solid) | `EMPTY` in `src/reel/Reel.tsx` |
| How grey and dim the footage bed is | `filter` in `src/reel/FootageBed.tsx` |
| Which footage the bed shows | The picker's Background section: add folders (this year's footage from them), Shuffle, and how far from its own week a week's stills may come (around that week, six weeks either side, any time of the year); saved as `bed` in `picks.json`. Each week takes at most two shots from one day before more (`PER_DAY` in `src/shared/bed.ts`); the more days the folders cover, the more varied the bed |
| A video behind the whole reel | The picker's Background section: a colour swirl, a Hilbert curve, or the path of your own clip; strength and whether the footage stills lie over it; saved as `backdrop` in `picks.json`, the file in the workspace's `backdrops` folder |
| How the swirl and the Hilbert curve look: scale, how far they bend, colours, how fast they move | `swirl` and `hilbert` in `src/backdrop/pattern.ts`; the blur (`BLUR`), loop length and drawing size in `src/backdrop/make.ts`. A changed pattern is a new file only for a new seed: delete the old ones from `backdrops` |
| How the opening's and dives' sound fades with the camera | `clipVolume` in `src/shared/sound.ts`; their loudness (`loudnorm` target) in `SOUND` in `src/ingest/ffmpegArgs.ts` |
| Strength choices for the background video | `STRENGTHS` in `src/picker/BackdropControls.tsx` |
| Which events are named in the fly-over | The picker's "Names in the fly-over" bar (all, or by kind; an event's own tick wins); saved as `names` in `picks.json` |
| Square shape, empty-day colour, trip colours | `src/ui/Grid.tsx` (shared with the picker) |

Run `npm test` after code changes: the storyboard and camera tests pin the shot order, total length and safe areas. If you change a pinned value on purpose, update its test in the same change.

Keep text inside Instagram's safe area: nothing important in the top 250 px or the bottom 350 px.
