---
name: reel-setup
description: Use when someone wants to make their own year-in-review reel with this repo for the first time - checking tools, installing, creating their private workspace, importing their events, reading their photo folders, and opening the footage picker.
---

# Setting up a reel

The goal is a person with their own events and photo folders looking at the picker in their browser. After that they choose footage and render on their own; you are not needed for that.

## Steps

1. **Check tools.** `node --version` must be 20 or later. `ffmpeg -version` and `ffprobe -version` must work. If ffmpeg is missing, tell them how to install it for their system (winget `Gyan.FFmpeg`, Homebrew `ffmpeg`, or their Linux package manager) and wait.
2. **Install.** `npm install` in the repo. Then `npm run demo` once: it proves the toolchain works and gives them a reel to look at (about a minute).
3. **Create the workspace** outside the repo, on a disk with room: proxies take roughly a tenth of the size of the original videos. Ask where their photos are and where the workspace should go. Do not put it on a synced cloud folder if they can avoid it.
4. **Point the repo at it.** Write `reel.local.json` in the repo root: `{"workspace": "<absolute path>"}`. It is gitignored; never commit it.
5. **Write `reel.config.json`** in the workspace. Required: `media` (list of folders, scanned recursively), `timezone` (IANA name of where they live, e.g. `Europe/Amsterdam`), `year`. Optional fields are in `schema/reel.config.schema.json`; the defaults are fine to start.
6. **Import events** with the `reel-import-events` skill: `events.json`, and `trips.json` if they travelled. Someone
   with an Instagram data download can skip steps 3 to 7: the `reel-instagram` skill makes the whole workspace from it
   in one command.
7. **Ingest:** `npm run ingest`. It prints progress and lists files it skipped and why. A second run only reads new files, so an interrupted run can simply be restarted.
8. **Open the picker:** `npm run picker`. Explain: click a square, pick and order footage, trim clips, tick "show its name in the fly-over" for highlights, mark one clip as the opening, then press Render. Squares they have not touched use suggested footage.

## Things that go wrong

- `Port 5170 is in use`: another picker is running. Close it, or set `REEL_PORT`.
- Many files skipped as "unsupported type": RAW files and documents are ignored on purpose.
- HEIC photos skipped with "HEIC needs ffmpeg 7.1 or newer": their ffmpeg is too old to put iPhone HEIC tiles together. Have them install a current one (winget `Gyan.FFmpeg`, Homebrew `ffmpeg`) and check that `ffmpeg -version` shows it, since an older copy earlier on PATH wins. Then run `npm run ingest` again; it reads the skipped files.
- Footage on the wrong day: usually a trip in another time zone. Add the trip to `trips.json` with a `timezone` and run ingest again: capture times are worked out again from the times stored with each file, without making proxies again.
- A media folder on a disk that is not plugged in: ingest keeps what it read from it before and says the folder was not found.
- Footage dated today, flagged "date from file": the file has no capture time (forwarded or downloaded). The person moves it by hand in the picker.

Before anything is committed, see the `reel-privacy` skill.
