import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { selectTargets } from "./fast-filter.mjs";

const GN = "https://news.google.com/rss/search?q=site:seleo.gr";
const ALL = [
  { source: "Seleo", url: GN },
  { source: "SKAI", url: "https://www.skai.gr/feed" },
  { source: "Pelop", url: "https://pelop.gr/feed/" },
];

test("no RELAY_ONLY relays everything and is not fast", () => {
  const r = selectTargets(ALL, "");
  assert.equal(r.fast, false);
  assert.equal(r.targets.length, 3);
  assert.deepEqual(r.skippedGoogle, []);
});

test("a list relays only those and is fast", () => {
  const r = selectTargets(ALL, "SKAI, Pelop");
  assert.equal(r.fast, true);
  assert.deepEqual(r.targets.map((t) => t.source), ["SKAI", "Pelop"]);
  assert.deepEqual(r.unknown, []);
});

test("an unknown name is reported so the run can fail loudly", () => {
  const r = selectTargets(ALL, "Pelop,Nope");
  assert.deepEqual(r.unknown, ["Nope"]);
  assert.equal(r.targets.length, 1);
});

// Ζ5 (29/11/2026, χάρτης 7079): η γρήγορη λωρίδα δεν έχει μνήμη συνδέσμων
// Google και ταβάνι ανάλυσης 0, άρα ένας κύριος στόχος Google News εδώ θα
// έδινε άρθρα με μόνιμη διεύθυνση news.google.com. Τον αγνοεί: κανένα αίτημα,
// κανένα σφάλμα, δεν είναι «άγνωστος». Τον φέρνει το πλήρες run.
test("fast run: a Google News primary is skipped silently, never requested, not unknown", () => {
  const r = selectTargets(ALL, "Seleo,Pelop");
  assert.equal(r.fast, true);
  assert.deepEqual(r.targets.map((t) => t.source), ["Pelop"]);
  assert.deepEqual(r.skippedGoogle, ["Seleo"]);
  assert.deepEqual(r.unknown, []);
  for (const t of r.targets) assert.ok(!t.url.startsWith("https://news.google.com/"));
});

test("full run keeps Google News primaries (they have the link memory there)", () => {
  const r = selectTargets(ALL, "");
  assert.ok(r.targets.some((t) => t.url === GN));
});

test("the shipped targets.json: every fast source the Worker sends is known, none relayed via Google", () => {
  const all = JSON.parse(readFileSync(new URL("./targets.json", import.meta.url), "utf8"));
  const r = selectTargets(all, "Seleo,Pelop,Thesstoday,OTA VOICE");
  assert.deepEqual(r.unknown, []);
  assert.equal(r.targets.length + r.skippedGoogle.length, 4);
  for (const t of r.targets) assert.ok(!t.url.startsWith("https://news.google.com/"), t.source);
});

test("relay.mjs: a fast run left only with skipped Google primaries exits 0, unknown names still fail", () => {
  const s = readFileSync(new URL("./relay.mjs", import.meta.url), "utf8");
  assert.match(s, /skippedGoogle: SKIPPED_GOOGLE/);
  assert.match(s, /if \(FAST && \(UNKNOWN_ONLY\.length > 0 \|\| \(TARGETS\.length === 0 && SKIPPED_GOOGLE\.length === 0\)\)\)/);
  assert.match(s, /if \(FAST && TARGETS\.length === 0\) \{[^}]*process\.exit\(0\)/);
});

test("relay-fast.yml no longer claims the lane carries no Google News primaries", () => {
  const y = readFileSync(new URL("./.github/workflows/relay-fast.yml", import.meta.url), "utf8");
  assert.doesNotMatch(y, /carries no GN primary/);
});
