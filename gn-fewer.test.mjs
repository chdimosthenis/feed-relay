import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  SPARSE_GN,
  loadWait,
  noteWait,
  parseEvery,
  prioritize,
  saveWait,
  sparseSkip,
} from "./gn-fewer.mjs";

test("οι αραιοί είναι οι 14 της μέτρησης, όλοι κύριοι στόχοι του targets.json", () => {
  assert.equal(SPARSE_GN.size, 14);
  const t = JSON.parse(readFileSync(new URL("./targets.json", import.meta.url), "utf8"));
  const list = Array.isArray(t) ? t : t.targets;
  const primaries = new Set(list.filter((x) => /^https:\/\/news\.google\.com\//.test(x.url)).map((x) => x.source));
  for (const s of SPARSE_GN) assert.ok(primaries.has(s), s);
});

test("κάθε αραιός ερωτάται ακριβώς 1 φορά στα 3 διαδοχικά runs", () => {
  for (const s of SPARSE_GN) {
    for (const start of [1, 100, 4918]) {
      const asked = [0, 1, 2].filter((k) => !sparseSkip(s, start + k)).length;
      assert.equal(asked, 1, `${s} από ${start}`);
    }
  }
});

test("οι αραιοί μοιράζονται στα runs, δεν ερωτώνται όλοι μαζί", () => {
  const perRun = [5000, 5001, 5002].map((r) => [...SPARSE_GN].filter((s) => !sparseSkip(s, r)).length);
  assert.equal(perRun.reduce((a, b) => a + b, 0), 14);
  assert.ok(Math.max(...perRun) < 14, JSON.stringify(perRun));
});

test("μη αραιός, χωρίς αριθμό run ή every 1: ερωτάται πάντα, όπως πριν", () => {
  assert.equal(sparseSkip("APE-MPE", 7), false);
  assert.equal(sparseSkip("Radiomax.gr", 0), false);
  assert.equal(sparseSkip("Radiomax.gr", NaN), false);
  for (const r of [1, 2, 3]) assert.equal(sparseSkip("Radiomax.gr", r, 1), false);
});

test("parseEvery: κενό → 3, ακέραιος ≥ 1 κρατιέται, σκουπίδι → 3", () => {
  assert.equal(parseEvery(undefined), 3);
  assert.equal(parseEvery(""), 3);
  assert.equal(parseEvery("1"), 1);
  assert.equal(parseEvery("4"), 4);
  assert.equal(parseEvery("0"), 3);
  assert.equal(parseEvery("x"), 3);
});

test("noteWait: κρατά την ΠΡΩΤΗ στιγμή αναμονής, σβήνει όταν αδειάσει", () => {
  const w = {};
  noteWait(w, "A", 5, 1000);
  noteWait(w, "A", 3, 2000);
  assert.equal(w.A, 1000);
  noteWait(w, "A", 0, 3000);
  assert.equal("A" in w, false);
});

test("prioritize: ο παλαιότερος πρώτος, οι υπόλοιποι στην κυκλική τους σειρά", () => {
  const ts = ["A", "B", "C", "D", "E"].map((source) => ({ source }));
  const out = prioritize(ts, { D: 500, B: 900 }).map((t) => t.source);
  assert.deepEqual(out, ["D", "B", "A", "C", "E"]);
  assert.deepEqual(prioritize(ts, {}).map((t) => t.source), ["A", "B", "C", "D", "E"]);
});

test("loadWait/saveWait: χαμένο ή χαλασμένο αρχείο → {}, έγκυρο → πίσω ίδιο", () => {
  const dir = mkdtempSync(join(tmpdir(), "gnw-"));
  assert.deepEqual(loadWait(join(dir, "none.json")), {});
  const bad = join(dir, "bad.json");
  writeFileSync(bad, "[1,2]");
  assert.deepEqual(loadWait(bad), {});
  const p = join(dir, "w.json");
  saveWait(p, { A: 123, B: 456 });
  assert.deepEqual(loadWait(p), { A: 123, B: 456 });
  writeFileSync(p, JSON.stringify({ A: 1, B: "x", C: -5 }));
  assert.deepEqual(loadWait(p), { A: 1 });
});
