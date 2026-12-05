import { existsSync, mkdirSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { MIN_FREE_BYTES, spaceProblem, withBundle } from "../src/server/space";

const GB = 1024 ** 3;

test("a render does not start when the drive with the temporary files is nearly full, and says which drive", () => {
  expect(MIN_FREE_BYTES).toBe(2 * GB);
  expect(spaceProblem(0.46 * GB, "C:\\Users\\someone\\AppData\\Local\\Temp")).toBe(
    "Only 0.5 GB free on C:\\, where the render keeps its temporary files. Free at least 2 GB and render again.");
  expect(spaceProblem(40 * GB, "C:\\Temp")).toBeUndefined();
});

test("the bundled reel is deleted after the render, whether it finished or failed", async () => {
  const made: string[] = [];
  const bundle = async () => {
    const dir = mkdtempSync(join(tmpdir(), "reel-bundle-test-"));
    mkdirSync(join(dir, "inner"));
    made.push(dir);
    return dir;
  };
  expect(await withBundle(bundle, async (url) => (existsSync(url) ? "used" : "missing"))).toBe("used");
  await expect(withBundle(bundle, async () => { throw new Error("render failed"); })).rejects.toThrow("render failed");
  expect(made.map(existsSync)).toEqual([false, false]);
});
