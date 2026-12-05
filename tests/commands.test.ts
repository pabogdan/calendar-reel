import { existsSync, mkdirSync, mkdtempSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { pickerStale, studioCommand, viteBuildCommand } from "../src/server/commands";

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

test("the picker is built again when any of its code is newer than the build", () => {
  const dir = mkdtempSync(join(tmpdir(), "reel-build-"));
  const built = join(dir, "dist", "index.html");
  const src = join(dir, "src", "picker");
  mkdirSync(join(dir, "dist"));
  mkdirSync(src, { recursive: true });
  mkdirSync(join(dir, "src", "shared"));
  writeFileSync(join(src, "App.tsx"), "");
  writeFileSync(join(dir, "src", "shared", "rotation.ts"), "");
  expect(pickerStale(built, [join(dir, "src")])).toBe(true);   // never built
  writeFileSync(built, "");
  const later = new Date(Date.now() + 60_000);
  utimesSync(built, later, later);
  expect(pickerStale(built, [join(dir, "src")])).toBe(false);
  const evenLater = new Date(Date.now() + 120_000);
  utimesSync(join(dir, "src", "shared", "rotation.ts"), evenLater, evenLater);
  expect(pickerStale(built, [join(dir, "src")])).toBe(true);
});
