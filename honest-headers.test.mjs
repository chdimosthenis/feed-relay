// Τρέχει χωρίς καμία εξάρτηση:  node --test
// Ζ5 (29/11/2026): ο αναμεταδότης λέει ποιος είναι και δεν προσποιείται browser.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { HONEST_UA, honestHeaders, isChallenge } from "./honest-headers.mjs";

const read = (p) => readFileSync(new URL(p, import.meta.url), "utf8");

test("το έντιμο UA είναι ακριβώς το Β1 του κορμού", () => {
  assert.equal(HONEST_UA, "tokastoraki-fetcher/1.0 (+https://tokastoraki.gr)");
});

test("οι κεφαλίδες: ΜΟΝΟ UA, Accept, Accept-Language", () => {
  for (const kind of ["rss", "sitemap", "wpjson", "html", "άγνωστο"]) {
    const h = honestHeaders(kind);
    assert.deepEqual(Object.keys(h).sort(), ["Accept", "Accept-Language", "User-Agent"]);
    assert.equal(h["User-Agent"], HONEST_UA);
  }
});

test("σελίδα πρόκλησης: από κεφαλίδα και από σώμα", () => {
  assert.equal(isChallenge("challenge", ""), true);
  assert.equal(isChallenge(null, "<!DOCTYPE html><html><head><title>Just a moment...</title>"), true);
  assert.equal(isChallenge(null, "<rss><channel></channel></rss>"), false);
  assert.equal(isChallenge(null, ""), false);
});

// ⛔ Ο ΦΡΟΥΡΟΣ. Κάθε αρχείο που στέλνει αίτημα σε τρίτο. Μεταμφίεση browser ή
// κεφαλίδα αναφοράς σε οποιοδήποτε = κόκκινο.
const SENDERS = [
  "relay.mjs", "resolve-google.mjs", "gapfill.mjs", "wp-history.mjs",
  "gn-measure.mjs", "honest-headers.mjs", ".github/workflows/probe.yml",
];
const DISGUISE = /Mozilla\/|Chrome\/|AppleWebKit|Safari\/|Sec-Fetch|Sec-CH-UA|Upgrade-Insecure/i;
const REFERER_HEADER = /["']?Referer["']?\s*:|-H\s+["']Referer/;

for (const f of SENDERS) {
  test(`${f}: καμία μεταμφίεση browser`, () => {
    assert.doesNotMatch(read(f), DISGUISE);
  });
  test(`${f}: καμία κεφαλίδα Referer`, () => {
    assert.doesNotMatch(read(f), REFERER_HEADER);
  });
}

test("relay.mjs, gapfill.mjs, wp-history.mjs παίρνουν τις κεφαλίδες από το honest-headers.mjs", () => {
  for (const f of ["relay.mjs", "gapfill.mjs", "wp-history.mjs"]) {
    assert.match(read(f), /from "\.\/honest-headers\.mjs"/, f);
    assert.match(read(f), /honestHeaders\(/, f);
  }
});

test("probe.yml στέλνει το ίδιο έντιμο UA", () => {
  assert.ok(read(".github/workflows/probe.yml").includes(`UA='${HONEST_UA}'`));
});

test("relay.mjs: το 503 ξαναζητιέται ΜΟΝΟ όταν δεν είναι σελίδα πρόκλησης", () => {
  const s = read("relay.mjs");
  assert.match(s, /if \(res\.status === 503 && !t\._retried\) \{\s*const body503[^]*?if \(!isChallenge\(res\.headers\.get\("cf-mitigated"\), body503\)\) \{\s*await new Promise/);
});

test("relay.yml: measure_gn με προεπιλογή false, και η measure_ua δεν υπάρχει πια", () => {
  const y = read(".github/workflows/relay.yml");
  assert.match(y, /measure_gn:[\s\S]*?type: boolean[\s\S]*?default: false/);
  assert.match(y, /RELAY_MEASURE_GN: \$\{\{ inputs\.measure_gn && '1' \|\| '' \}\}/);
  assert.doesNotMatch(y, /RELAY_MEASURE_UA|measure_ua:/);
});

test("relay-fast.yml δεν ανοίγει ποτέ τη σύγκριση", () => {
  assert.doesNotMatch(read(".github/workflows/relay-fast.yml"), /RELAY_MEASURE_GN|measure_gn/);
});
