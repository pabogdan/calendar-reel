import { expect, test } from "vitest";
import { onToggle } from "../src/picker/onToggle";

test("a ticked box is saved as ticked even though React puts the box back before the save runs", () => {
  const changes: ((v: boolean[]) => boolean[])[] = [];
  const handler = onToggle<boolean[]>((change) => void changes.push(change), (list, on) => [...list, on]);
  const target = { checked: true };
  handler({ target });
  target.checked = false;   // React restores the controlled box until the new state arrives
  expect(changes[0]([])).toEqual([true]);
});
