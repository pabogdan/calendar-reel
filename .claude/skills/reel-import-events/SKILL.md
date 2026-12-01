---
name: reel-import-events
description: Use when turning someone's list of concerts, festivals, shows or trips - a CSV, a calendar export, ticket emails, a pasted list, another tool's file - into the events.json and trips.json files of their reel workspace.
---

# Importing events

The reel needs two files in the workspace. Both are described in `schema/`.

**events.json**: a list of `{ "date": "YYYY-MM-DD", "name": "...", "kind": "concert" | "festival" | "comedy" | "other", "until"?: "YYYY-MM-DD", "venue"?: "...", "city"?: "..." }`. `until` makes a multi-day festival. Any other kind name works too; it gets the colour for `other` unless `kinds` in the config gives it one. Ids are made from date and name if left out.

**trips.json** (optional): `{ "from": "...", "to": "...", "label"?: "...", "kind": "work" | "fun" | "other", "timezone"?: "Asia/Tokyo" }`. Trips are tinted and outlined on the grid. Give `timezone` for trips in another zone, so late-night clips land on the right day.

## Rules

- **Never carry money over.** No prices, totals, or payment details, even if the source has them. The schema strips unknown fields, but do not rely on that: leave them out.
- Only events the person actually went to. Leave out cancelled ones and tickets they did not use, unless they say otherwise.
- One entry per event, not per ticket. A festival is one entry with `date` and `until`.
- Keep the person's own names for events; do not "correct" band names.
- Dates are local dates where the event happened. A show that ends after midnight still has the evening's date.

## Sources

- **CSV or spreadsheet:** map the columns, show the person the first few rows of the result, then write the file.
- **Calendar export (.ics):** take events in the year; ask which calendars or keywords mean "went to a show", because calendars also hold meetings.
- **A pasted list:** parse it, then read it back as a short table for confirmation.
- **Another tool's data file:** read only the fields above. If that tool is private, write the export there and keep it out of this repo.

Validate after writing: `npm run picker` shows the events as coloured squares, and the closing counts look right.
