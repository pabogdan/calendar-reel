---
name: reel-privacy
description: Use before committing anything in this repo, before sharing a rendered reel, and whenever personal data (events, photos, paths, names, money) comes near the repo.
---

# Keeping personal things out

This repo is public. A person's reel is made from their private life. The two never mix.

## Never in the repo

- The workspace or anything from it: `events.json`, `trips.json`, `media.json`, `picks.json`, proxies, renders.
- `reel.local.json` (it names the workspace path; it is gitignored).
- Real event names, dates, venues, people's names, or file paths in tests, fixtures, docs, comments or commit messages. Tests use invented data (see `tests/helpers.ts` and `examples/demo/`).
- Money in any form. The data formats have no price fields, and nothing should add one.

Before a commit: `git status` and read the diff. Anything that looks like a real person's event, place or path does not go in.

## Before posting a reel

- **People:** footage of friends goes out under the person's name. Ask them to check who appears. Anyone who did not agree: hide that clip in the picker (Hide removes it everywhere) and render again.
- **Places:** the reel shows dates and, through trip outlines and captions, where someone was. Fine for past trips; think twice about showing a home city's regular venues with exact dates, or upcoming plans.
- **Listen too:** the opening and dives play their own sound, which can carry voices and conversations. A clip someone would not want heard: choose another for the opening or dive, or render with `"sound": false`.
- **Watch it once, start to end,** at full size. Squares are small but a face can still be recognised.
- The MP4 carries no location data: renders are made from frames, not from the original files.
