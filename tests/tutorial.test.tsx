import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { STEPS, Tutorial, tutorialSeen, markTutorialSeen } from "../src/picker/Tutorial";

function memory(): Pick<Storage, "getItem" | "setItem"> {
  const items = new Map<string, string>();
  return { getItem: (k) => items.get(k) ?? null, setItem: (k, v) => void items.set(k, v) };
}

test("the guide opens by itself the first time only", () => {
  const storage = memory();
  expect(tutorialSeen(storage)).toBe(false);
  markTutorialSeen(storage);
  expect(tutorialSeen(storage)).toBe(true);
});

test("the guide walks through the picker in order, naming its controls as they appear on screen", () => {
  expect(STEPS.map((s) => s.title)).toEqual([
    "Your year, one square a day", "Pick a day", "Choose what plays", "Names in the fly-over", "The opening and the dives",
    "A background", "Check it, then render",
  ]);
  const text = STEPS.map((s) => s.body).join(" ");
  for (const label of ["Keep these suggestions", "Use as opening", "Dive in here", "Show its name in the fly-over", "Closing screen", "Render", "Hide", "⟲"]) {
    expect(text).toContain(label);
  }
});

test("each step shows where it is in the guide, with a way back, on, and out", () => {
  const first = renderToStaticMarkup(createElement(Tutorial, { onClose: () => {} }));
  expect(first).toContain(STEPS[0].title);
  expect(first).toContain(`1 of ${STEPS.length}`);
  expect(first).toContain("Next");
  expect(first).toContain("Skip the guide");
  expect(first).not.toContain(">Back<");
  const last = renderToStaticMarkup(createElement(Tutorial, { onClose: () => {}, startAt: STEPS.length - 1 }));
  expect(last).toContain(">Back<");
  expect(last).toContain("Start picking");
});
