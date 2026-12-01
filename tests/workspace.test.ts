import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, expect, test } from "vitest";
import { z } from "zod";
import { findWorkspace, readJson, writeJsonAtomic } from "../src/shared/workspace";

const tmp = () => mkdtempSync(join(tmpdir(), "reel-ws-"));

afterEach(() => {
  delete process.env.REEL_WORKSPACE;
});

test("findWorkspace explains a missing reel.local.json", () => {
  expect(() => findWorkspace(tmp())).toThrow(/reel.local.json/);
});

test("findWorkspace reads reel.local.json", () => {
  const repo = tmp();
  writeFileSync(join(repo, "reel.local.json"), JSON.stringify({ workspace: "/some/where" }));
  expect(findWorkspace(repo).root).toBe(resolve(repo, "/some/where"));
});

test("a relative workspace path is made absolute, from the repo for the file and from the current folder for the variable", () => {
  const repo = tmp();
  writeFileSync(join(repo, "reel.local.json"), JSON.stringify({ workspace: "my-ws" }));
  expect(findWorkspace(repo).root).toBe(join(repo, "my-ws"));
  process.env.REEL_WORKSPACE = "rel-ws";
  expect(findWorkspace(repo).root).toBe(join(process.cwd(), "rel-ws"));
});

test("REEL_WORKSPACE wins over reel.local.json", () => {
  const repo = tmp();
  writeFileSync(join(repo, "reel.local.json"), JSON.stringify({ workspace: "/from/file" }));
  process.env.REEL_WORKSPACE = "/from/env";
  expect(findWorkspace(repo).root).toBe(resolve("/from/env"));
});

test("readJson returns the fallback for a missing file and validates an existing one", () => {
  const ws = { root: tmp() };
  const schema = z.object({ a: z.number() });
  expect(readJson(ws, "x.json", schema, { a: 1 })).toEqual({ a: 1 });
  writeFileSync(join(ws.root, "x.json"), JSON.stringify({ a: "no" }));
  expect(() => readJson(ws, "x.json", schema)).toThrow(/x.json/);
});

test("writeJsonAtomic writes and round-trips", () => {
  const ws = { root: tmp() };
  writeJsonAtomic(ws, "p.json", { b: [1, 2] });
  expect(JSON.parse(readFileSync(join(ws.root, "p.json"), "utf8"))).toEqual({ b: [1, 2] });
});

test("writeJsonAtomic leaves the old file intact when serialising fails", () => {
  const ws = { root: tmp() };
  writeJsonAtomic(ws, "p.json", { ok: true });
  expect(() => writeJsonAtomic(ws, "p.json", { bad: 1n })).toThrow();
  expect(JSON.parse(readFileSync(join(ws.root, "p.json"), "utf8"))).toEqual({ ok: true });
  expect(readdirSync(ws.root)).toEqual(["p.json"]);
});
