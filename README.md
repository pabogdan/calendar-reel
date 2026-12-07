# calendar-reel

![calendar-reel: a year as a calendar of squares, flown over in 3D](docs/social-preview.png)

Turn a year of concerts, festivals and shows, plus your own photos and videos, into a vertical year-in-review reel.

The reel is built on a contribution-style calendar: one rounded square per day. Every event's square is a tiny window playing that night's footage. The reel opens full screen on one moment, pulls back until it is one square among hundreds, tilts into a slow fly-over of the whole year, dives back into the clips you chose on the way, fades, and ends on the year as a strip seen from above, top to bottom of the frame on its right, beside the year's counts, every square still playing.

You choose what plays where in a small local picker, then render. Everything runs on your machine; nothing is uploaded.

## Quick start

You need Node 20 or later and ffmpeg (with ffprobe) on your PATH. For iPhone HEIC photos ffmpeg must be 7.1 or newer: older ones cannot put their tiles together, and those photos are skipped with a message saying so (`ffmpeg -version`; on Windows, `winget install Gyan.FFmpeg`, and make sure no older ffmpeg comes before it on PATH).

```bash
npm install
npm run demo        # invented events and generated clips -> examples/demo/workspace/out/demo-reel.mp4
```

Then, with [Claude Code](https://claude.com/claude-code) in this folder, ask it to set up your own reel: the `reel-setup` skill walks through it. By hand:

1. Make a workspace folder outside this repo and write `reel.local.json` here: `{"workspace": "/path/to/workspace"}`.
2. In the workspace, write `reel.config.json` (`media` folders, `timezone`, `year`) and `events.json` (see below).
3. `npm run ingest` reads your media and makes small copies for the reel (re-run any time; it only reads new files). It first checks each new file's year, passing over files whose name already says another year (`IMG_20170612_...`) without opening them, then makes thumbnails and photo copies for the reel's year only. A video's playable copies (720 px for the picker, 240 px for the reel) are made from one read of it when first needed: the picker prepares the clips of the event you open, an H.264 clip plays from the original meanwhile, and while no import is running the picker prepares the rest of the reel's clips in the background. A render makes any still missing before it starts. It prints how far it is and the time left, and the picker shows the same as a bar while it runs.
4. `npm run picker` opens the picker. The first time, a short guide walks through it (Guide in the header opens it again). Pick footage, trim clips, choose highlights, the opening moment (its trim sets how long it plays) and clips to dive into, press Render. "Closing screen" shows the reel's last frame as a still, rendered the way the export renders it, so you can check the counts and the year before exporting. After the first render the button says about how long a render takes; while one runs it shows the time left, and Cancel stops it. A photo or clip stored the wrong way round turns a quarter turn at a time with ⟲ and ⟳ in its square's list, everywhere it is shown. On a day of a trip, "Make this trip an event" gives the trip's days squares of their own for holiday footage.
5. Optionally, a video behind the whole reel: in the picker's Background section, make a colour swirl or a warped Hilbert curve (each press a new one, about ten seconds to make), or paste the path of a clip of your own. Either becomes a seamless loop the reel's size in the workspace's `backdrops` folder; an own clip is cut to its first 30 seconds, with its end crossfaded into its start. Choose how strongly it shows; it replaces the footage stills under the calendar unless you tick them back on.

### From an Instagram download

No list of events? Ask Instagram for your data (Accounts Centre > Your information and permissions > Download your information; format JSON, high quality), unpack it, and run:

```bash
npm run instagram -- path/to/download --workspace path/to/new/workspace --year 2026 --timezone Europe/Amsterdam
```

It copies that year's stories, reels and posts into the workspace, gives every night with stories a square (named from a caption), suggests trips from where things were filmed, reads the footage, and opens the reel on what reached the most people, diving into the next few. Then `npm run picker`. It reads nothing but your own posts and their insights: messages, likes and searches in the download are never opened. Times are when things were posted, since Instagram keeps no capture time, and its copies are at most 720 pixels wide; add your own photo folders to `media` for sharper footage. Running it again only adds what is new; `--moments` adds story nights to an `events.json` you already have.

`npm run studio` opens Remotion Studio to scrub through the reel; `npm run render` renders without the picker.

## Your data

Everything personal lives in the workspace, never in this repo.

| File | What | Written by |
|---|---|---|
| `reel.config.json` | media folders, time zone, year, optional colours, length, tempo, captions, closing text | you |
| `events.json` | `{date, name, kind, until?, venue?, city?}` per event | you or the `reel-import-events` skill |
| `trips.json` | optional `{from, to, kind: work/fun/other, label?, timezone?}`, drawn as outlined areas; a label naming countries ("Chile and Peru") puts their flags on the trip | you |
| `media.json` | every photo and video found, with capture time and proxies | `npm run ingest` |
| `picks.json` | what plays in each square, trims, highlights, opening, dives, hidden items, the background video | the picker |
| `backdrops/` | background videos made from a pattern or your own clip | the picker |

JSON Schemas for all of them are in [`schema/`](schema/). There are no money fields, and imports drop any they find.

Footage is matched to events by capture time (EXIF, video metadata, the file name, or as a last resort the file date). A night lasts until 06:00, so a clip at 00:30 belongs to the evening before. Matching only suggests; the picker decides.

## How it is built

- `src/ingest`: scans folders, reads capture times, makes proxies with ffmpeg.
- `src/instagram`: makes a workspace from an Instagram data download.
- `src/backdrop`: the background video: the built-in patterns, drawn in plain code and piped to ffmpeg, and loops of your own clips.
- `src/shared`: matching, picks and suggestions, grid layout, storyboard and camera. Pure and tested.
- `src/server`: a local server (127.0.0.1) for the picker and the renderer.
- `src/picker`: the footage picker (React, Vite).
- `src/reel`: the [Remotion](https://www.remotion.dev) composition: the grid under a CSS 3D camera.
- `src/ui/Grid.tsx`: the grid, shared by the picker and the reel.
- `.claude/skills`: setup, importing events, a workspace from Instagram, styling, rendering, privacy.

`npm test` runs the tests. Tests that need ffmpeg are skipped without it.

## Licences

This repo: MIT. It renders with Remotion, whose licence is free for individuals and for companies of up to three people; larger companies need a [company licence](https://www.remotion.pro/license).

Flags are drawn with [Twemoji](https://github.com/jdecked/twemoji)'s country flags (graphics CC-BY 4.0), from the `country-flag-emoji-polyfill` package, because Windows has no flag emoji of its own.

The reel carries the sound of the clips that fill the screen, the opening and each dive, evened out in loudness and faded in and out with the camera; the squares in the fly-over stay silent. `"sound": false` in the config renders it silent.

Renders draw on the graphics card and decode clips on four threads, about twice as fast as drawing on the processor. If a render fails at once on a machine whose graphics card Chrome cannot use, it is tried again on the processor; `"gpu": false` in the config always draws on the processor. No music is included: add a track in Instagram (it can mix your clips' sound under it), and set `tempo` in the config to cut on its beat.

## Privacy

Read the `reel-privacy` skill before posting: check with the friends who appear, and hide footage of anyone who did not agree.
