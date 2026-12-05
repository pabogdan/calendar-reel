import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { Background } from "../src/picker/Background";
import { createApi } from "../src/picker/api";
import type { State } from "../src/server/state";
import { EMPTY_PICKS, type BedItem, type Picks } from "../src/shared/schema";
import { config } from "./helpers";

const folder = "/invented/Walks";
const old: BedItem = { id: "b1", path: `${folder}/a.jpg`, folder: "Walks", type: "photo", day: "2025-05-01", thumb: "bed-b1/thumb.jpg" };
const state = (picks: Picks, bed: BedItem[] = []) => ({ config: config(), picks, bed, cells: [] }) as unknown as State;
const html = (s: State, missing: string[] = []) =>
  renderToStaticMarkup(<Background state={s} api={createApi()} save={() => {}} status={{ missing, scanning: false }} />);

test("with no folders, the background says it uses footage from around each week", () => {
  expect(html(state(EMPTY_PICKS))).toContain("The background uses footage from around each week.");
});

test("with folders holding nothing from this year, it says the default is used, and counts what is there", () => {
  const out = html(state({ ...EMPTY_PICKS, bed: { folders: [folder], seed: 0, reach: "week" } }, [old]));
  expect(out).toContain("Nothing from this year in these folders yet");
  expect(out).toContain(folder);
  expect(out).toContain("1 photo");
});

test("a folder that cannot be found says so", () => {
  expect(html(state({ ...EMPTY_PICKS, bed: { folders: [folder], seed: 0, reach: "week" } }), [folder])).toContain("not found");
});
