import { expect, test } from "vitest";
import { createSaver } from "../src/picker/saver";
import { EMPTY_PICKS, type Picks } from "../src/shared/schema";

/** A server that answers the first save slowly and later ones quickly, as a real one may. */
function fakeApi() {
  const saved: Picks[] = [];
  let calls = 0;
  return {
    saved,
    savePicks: (p: Picks) =>
      new Promise<{ picks: Picks }>((resolve) => {
        const delay = calls++ === 0 ? 30 : 1;
        setTimeout(() => {
          saved.push(p);
          resolve({ picks: p });
        }, delay);
      }),
  };
}

test("two quick edits are both kept, applied in order to the latest picks", async () => {
  const api = fakeApi();
  const shown: Picks[] = [];
  const saver = createSaver(api, EMPTY_PICKS, (s) => shown.push(s.picks), () => {});
  const first = saver.edit((p) => ({ ...p, hidden: [...p.hidden, "a"] }));
  const second = saver.edit((p) => ({ ...p, hidden: [...p.hidden, "b"] }));
  await Promise.all([first, second]);
  expect(api.saved.map((p) => p.hidden)).toEqual([["a"], ["a", "b"]]);
  expect(shown.at(-1)!.hidden).toEqual(["a", "b"]);
});

test("a refused save reports the error and later edits start from the last saved picks", async () => {
  let fail = true;
  const errors: string[] = [];
  const api = {
    savePicks: async (p: Picks) => {
      if (fail) {
        fail = false;
        throw new Error("hidden: expected array");
      }
      return { picks: p };
    },
  };
  const saver = createSaver(api, EMPTY_PICKS, () => {}, (e) => errors.push(e));
  await saver.edit((p) => ({ ...p, hidden: ["bad"] }));
  await saver.edit((p) => ({ ...p, hidden: [...p.hidden, "ok"] }));
  expect(errors).toEqual(["hidden: expected array"]);
  expect(saver.current().hidden).toEqual(["ok"]);
});
