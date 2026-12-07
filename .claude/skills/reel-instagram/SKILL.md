---
name: reel-instagram
description: Use when someone has an Instagram data download (or wants a reel without keeping a list of their events) and wants it turned into a reel workspace - their stories, reels and posts as footage, a square for every night they posted stories, trips from where they filmed, and the opening and dives chosen from what reached the most people.
---

# A reel from an Instagram download

One command does the work: `npm run instagram`. It reads the download itself, so **do not open, list or read the
download's files**. They are large, and they hold private messages, likes and searches that the reel never needs. Read
only what the command prints.

## 1. Get the download

In Instagram: Accounts Centre > Your information and permissions > Download your information. Ask for **JSON** (not
HTML), **high** media quality, and a date range that covers the whole year. Everything is simplest; at the least
"Content" and, for the reach numbers, the insights. Instagram emails a link a while later; a large account comes in
several zips. Unpack them all into one folder.

## 2. Run it

New workspace (a folder outside this repo, with room for copies of the footage):

```bash
npm run instagram -- "<unpacked folder>" --workspace "<new workspace folder>" --year 2026 --timezone Europe/Amsterdam
```

`--year` defaults to the latest year in the download, `--timezone` to this machine's. With `--workspace`, the repo is
pointed at it (`reel.local.json`) unless it already points somewhere. Without `--workspace`, it tops up the workspace
the repo already uses.

It copies the year's items into `<workspace>/instagram` (names carry the exact time they were posted, since Instagram
keeps no capture time), writes `reel.config.json`, `trips.json` and `events.json` where missing, reads the footage, and
sets the opening and dives where none are chosen. Running it again copies only what is new and keeps every edit.

## 3. What is left for the person (and you)

- **Name the trips.** The output lists each suggested trip as `Trip <from> to <to>, near <lat>, <lon>`. Add a `label`
  (the country: it shows its flag), `kind` (`work`, `fun`, `other`) and `timezone` to each in `trips.json`, fix dates the
  person remembers better, and run `npm run ingest` (quick: it only places footage again). Trips come only from items
  with a location, so short or unfilmed trips are missing: ask.
- **Events** are one `story` square per night with stories, named from a caption. Offer to rename them, or to merge
  them with a real list (the `reel-import-events` skill). Someone with their own events.json already: add
  `--moments` to add only the story nights their list does not cover.
- Then `npm run picker`, as in `reel-setup`.

## Limits worth saying

- Times are when an item was **posted**, not filmed: a story posted the next morning lands on the next day.
- Instagram's copies are 360 to 720 pixels wide: fine in the squares, soft full screen. For a sharper opening and dives,
  add the person's own photo folders to `media` in the config and run `npm run ingest`; the picker then shows both.
- Captions become event names shown in the fly-over. Before posting the reel, see `reel-privacy`.

Never copy anything from the download or the workspace into this repo.
