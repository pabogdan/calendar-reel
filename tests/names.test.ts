import { expect, test } from "vitest";
import { namedFit } from "../src/picker/names";
import type { State } from "../src/server/state";
import { buildCells } from "../src/shared/cells";
import { matchMedia } from "../src/shared/match";
import { resolvePicks } from "../src/shared/resolve";
import { buildStoryboard } from "../src/shared/storyboard";
import { EMPTY_PICKS } from "../src/shared/schema";
import { addDays } from "../src/shared/dates";
import { config, ev } from "./helpers";

test("naming every one of 30 weekly events names more than fit, and the fit is the storyboard's caption count", () => {
  const c = config();
  const events = Array.from({ length: 30 }, (_, i) => ev(addDays("2026-01-05", i * 7), `Week ${i}`));
  const picks = { ...EMPTY_PICKS, names: { kinds: "all" as const } };
  const resolved = resolvePicks(events, [], picks, matchMedia(events, [], c), c);
  const cells = buildCells(2026, resolved, [], c, "2026-12-01");
  const { named, fit } = namedFit({ resolved, cells, config: c } as State);
  expect(named).toBe(30);
  expect(fit).toBeLessThan(named);
  expect(fit).toBe(buildStoryboard(resolved, cells, c).captions.length);
});
