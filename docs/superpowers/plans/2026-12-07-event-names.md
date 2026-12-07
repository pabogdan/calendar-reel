# Renaming an event in the picker Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The event panel's heading is a text box whose name the picker and the reel use, saved in `picks.json`.

**Architecture:** An optional `name` on an event's picks entry; `resolvePicks` puts it on the resolved event, so every
reader of `r.event.name` follows. A pure `rename` op in `picksOps`; the panel heading becomes an input calling it.

**Tech Stack:** TypeScript, zod, React, Vitest (run from PowerShell).

**Spec:** `docs/superpowers/specs/2026-12-07-event-names-design.md`

## Global Constraints

- The picker never writes `events.json`; an event's id never changes on rename.
- A trimmed name that is empty or equal to the original removes the override.

## Review Focus

- A rename of an event never reviewed keeps its suggested footage (Task 2 test).
- Clearing the name brings back the original, also after a reload (Task 2 test).
- A rename on a picker-made event (`picks.added`) works the same way (covered: `rename` takes the original by argument).
- Escape while typing leaves the saved name alone (Task 3, by hand).
- Whitespace around a name is trimmed (Task 2 test).

---

### Task 1: The name in picks, applied on resolve

**Files:**
- Modify: `src/shared/schema.ts` (`EventPicks`), `src/shared/resolve.ts`, `schema/picks.schema.json` (via `npm run schema`)
- Test: `tests/resolve.test.ts`

**Interfaces:**
- Produces: `EventPicks.name?: string` (min length 1); resolved `r.event.name` is the override when set, `r.event.id` unchanged.

- [ ] **Step 1:** test `"a name chosen in the picker replaces the event's own, keeping its id"`:
  `setup([a], [photoA], { events: { [a.id]: { items: [], name: "Renamed" } } }).events[0].event` equals `{ ...a, name: "Renamed" }`.
- [ ] **Step 2:** run, expect FAIL.
- [ ] **Step 3:** add the field; in `resolvePicks` the reviewed branch returns `event: own.name ? { ...event, name: own.name } : event`.
- [ ] **Step 4:** run all tests, expect PASS; `npm run schema`.

### Task 2: `rename` in picksOps

**Files:**
- Modify: `src/shared/picksOps.ts`
- Test: `tests/picksOps.test.ts`

**Interfaces:**
- Consumes: Task 1's `EventPicks.name`.
- Produces: `rename(picks: Picks, r: ResolvedEvent, name: string, original: string): Picks`.

- [ ] **Step 1:** tests:
  - `"renaming an unreviewed event keeps its suggestions"`: `rename(EMPTY_PICKS, suggested, "  New  ", "Alpha").events[e.id]` equals `{ items: [{ media: "p1" }, { media: "v1" }], cover: "p1", name: "New" }`.
  - `"an empty name or the original one brings the original back"`: from the above, `rename(p, reviewed(p), "", "Alpha")` and `rename(p, reviewed(p), "Alpha", "Alpha")` both give an entry with no `name` key.
- [ ] **Step 2:** run, expect FAIL.
- [ ] **Step 3:** implement with `edit(review(picks, r), ...)`, removing the key when the trimmed name is empty or the original.
- [ ] **Step 4:** run, expect PASS.

### Task 3: The heading as a text box

**Files:**
- Modify: `src/picker/EventPanel.tsx` (heading at the `<h2>`), `src/picker/index.html` (style)

**Interfaces:**
- Consumes: `rename`; the original is the event's name in `state.events` or `state.picks.added` by id.

- [ ] **Step 1:** an `<input className="title-name">` in the `<h2>`, holding a draft reset when the event or its name
  changes; saves on Enter and on blur when the trimmed draft differs; Escape restores the shown name and blurs.
- [ ] **Step 2:** style it to read as the heading (no box until hover or focus).
- [ ] **Step 3:** full test suite and `npx tsc --noEmit -p .`; check by hand in the picker.
- [ ] **Step 4:** commit spec, plan and code.
