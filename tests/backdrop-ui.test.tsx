import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { Background } from "../src/picker/Background";
import { createApi } from "../src/picker/api";
import type { State } from "../src/server/state";
import { chooseBackdrop, setBackdropLook } from "../src/shared/picksOps";
import { EMPTY_PICKS, type Picks } from "../src/shared/schema";
import { config } from "./helpers";

const state = (picks: Picks) => ({ config: config(), picks, bed: [], cells: [] }) as unknown as State;
const html = (picks: Picks) =>
  renderToStaticMarkup(<Background state={state(picks)} api={createApi()} save={() => {}} status={{ missing: [], scanning: false }} />);
const swirl = chooseBackdrop(EMPTY_PICKS, { file: "swirl-12-1080x1920.mp4", duration: 10 }, { style: "swirl", seed: 12 });

test("without a background video it says the background is plain, and offers both patterns and an own video", () => {
  const out = html(EMPTY_PICKS);
  expect(out).toContain("Plain dark behind the calendar.");
  expect(out).toContain("Make a colour swirl");
  expect(out).toContain("Make a Hilbert curve");
  expect(out).toContain("Use this video");
  expect(out).not.toContain("Not shown while the background video plays");
});

test("with a pattern it plays a preview, names it, and offers another one", () => {
  const out = html(swirl);
  expect(out).toContain('src="/backdrop/swirl-12-1080x1920.mp4"');
  expect(out).toContain("A colour swirl (no. 12)");
  expect(out).toContain("Another one");
  expect(out).toContain("Not shown while the background video plays");
});

test("an own video is named by its path, has no Another one, and a strength off the list is still shown", () => {
  const own = setBackdropLook(chooseBackdrop(EMPTY_PICKS, { file: "clip-abc-1080x1920.mp4", duration: 7 }, { clip: "/invented/Sea.mp4" }), { strength: 0.6, bed: true });
  const out = html(own);
  expect(out).toContain("Your video, /invented/Sea.mp4");
  expect(out).not.toContain("Another one");
  expect(out).toContain("60%");
  expect(out).not.toContain("Not shown while the background video plays");
});
