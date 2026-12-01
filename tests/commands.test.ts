import { existsSync } from "node:fs";
import { expect, test } from "vitest";
import { studioCommand, viteBuildCommand } from "../src/server/commands";

test("Studio starts through node itself, with the entry as one argument and no JSON a shell could mangle", () => {
  const entry = "C:/My Projects/calendar reel/src/reel/index.ts";
  const [cmd, args] = studioCommand(entry);
  expect(cmd).toBe(process.execPath);
  expect(existsSync(args[0])).toBe(true);
  expect(args.slice(1)).toEqual(["studio", entry]);
});

test("the picker build also runs without a shell", () => {
  const [cmd, args] = viteBuildCommand();
  expect(cmd).toBe(process.execPath);
  expect(existsSync(args[0])).toBe(true);
  expect(args[1]).toBe("build");
});
