// Τρέχει χωρίς καμία εξάρτηση:  node --test
//
// Κύματα των κύριων στόχων Google News (χάρτης 7405/7406). ⛔ Κανόνας 7155: το
// δίκτυο μπλοκαρισμένο σε όλο το αρχείο, κάθε κλήση του `fetch` μετριέται, και το
// σύνολο πρέπει να είναι 0. Η D1, ο αναλυτής και ο ύπνος είναι ενέσιμοι.

import { test, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  DEFAULT_PAUSE_MS,
  DEFAULT_WAVES,
  parsePause,
  parseWaves,
  runWaves,
  splitWaves,
  waveShare,
} from "./gn-waves.mjs";
import {
  finalizePrimary,
  markRefused,
  newRunContext,
  planPrimary,
  resolveFair,
} from "./link-memo.mjs";

let netCalls = 0;
const realFetch = globalThis.fetch;
globalThis.fetch = () => {
  netCalls++;
  throw new Error("δίκτυο μπλοκαρισμένο στα τεστ (κανόνας 7155)");
};
after(() => {
  globalThis.fetch = realFetch;
  assert.equal(netCalls, 0, "κανένα αίτημα δικτύου από τα τεστ");
});

const T = (n) => Array.from({ length: n }, (_, i) => ({ source: `S${i}` }));
const sleeper = () => {
  const calls = [];
  const fn = async (ms) => void calls.push(ms);
  fn.calls = calls;
  return fn;
};

test("ΔΙΑΚΟΠΤΗΣ: GN_WAVES — κενό → 4, «1» → 1, άκυρο → 1 (η παλιά σειρά)· παύση: κενό → 20 s", () => {
  assert.equal(parseWaves(undefined), DEFAULT_WAVES);
  assert.equal(parseWaves(""), DEFAULT_WAVES);
  assert.equal(parseWaves("1"), 1);
  assert.equal(parseWaves("4"), 4);
  for (const bad of ["0", "-2", "2.5", "abc"]) assert.equal(parseWaves(bad), 1);
  assert.equal(parsePause(undefined), DEFAULT_PAUSE_MS);
  assert.equal(parsePause("0"), 0);
  assert.equal(parsePause("x"), DEFAULT_PAUSE_MS);
});

test("ΚΟΜΜΑΤΙΑ: 55 στόχοι σε 4 κύματα 14/14/14/13, με τη σειρά τους· κανένα άδειο", () => {
  const p = splitWaves(T(55), 4);
  assert.deepEqual(p.map((x) => x.length), [14, 14, 14, 13]);
  assert.deepEqual(p.flat().map((t) => t.source), T(55).map((t) => t.source));
  assert.deepEqual(splitWaves(T(2), 4).map((x) => x.length), [1, 1]);
  assert.deepEqual(splitWaves(T(5), 1).map((x) => x.length), [5]);
});

test("GN_WAVES=1: ένα κύμα, όλο το ταβάνι, καμία παύση (= η σειρά πριν από τα κύματα)", async () => {
  const ctx = newRunContext(200);
  const s = sleeper();
  const seen = [];
  const r = await runWaves({
    targets: T(55), waves: 1, ctx, pauseMs: 20_000, sleep: s,
    runWave: async (part) => {
      seen.push({ n: part.length, budget: ctx.budget });
      ctx.budget -= 150;
      ctx.calls += 150;
    },
  });
  assert.deepEqual(seen, [{ n: 55, budget: 200 }]);
  assert.equal(s.calls.length, 0);
  assert.equal(r.skipped.length, 0);
  assert.equal(ctx.budget, 50);
});

test("ΜΕΡΙΔΙΟ ΧΩΡΙΣ ΑΠΩΛΕΙΑ: ό,τι δεν ξόδεψε ένα κύμα περνά στα επόμενα, το σύνολο ≤ ταβάνι", async () => {
  const ctx = newRunContext(200);
  const shares = [];
  const use = [10, 64, 200, 200];
  await runWaves({
    targets: T(8), waves: 4, ctx, pauseMs: 0, sleep: sleeper(),
    runWave: async (_part, k) => {
      shares.push(ctx.budget);
      const u = Math.min(use[k - 1], ctx.budget);
      ctx.budget -= u;
      ctx.calls += u;
    },
  });
  // 200/4=50 (ξοδεύει 10) · 190/3=64 (64) · 126/2=63 (63) · 63 (63)
  assert.deepEqual(shares, [50, 64, 63, 63]);
  assert.equal(ctx.calls, 200);
  assert.equal(ctx.budget, 0);
  assert.equal(waveShare(7, 1), 7);
  assert.equal(waveShare(7, 2), 4);
});

test("ΣΤΑΣΗ ΣΤΟ ΚΥΜΑ 3: τα 1-2 έτρεξαν, το 4 ΔΕΝ τρέχει καθόλου (κανένα αίτημα), παύσεις μόνο ανάμεσα σε όσα έτρεξαν", async () => {
  const ctx = newRunContext(200);
  const s = sleeper();
  const ran = [];
  const lines = [];
  const r = await runWaves({
    targets: T(8), waves: 4, ctx, pauseMs: 20_000, sleep: s, log: (l) => lines.push(l),
    runWave: async (part, k) => {
      ran.push(k);
      if (k === 3) markRefused(ctx);
      else {
        ctx.budget -= 2;
        ctx.calls += 2;
      }
    },
  });
  assert.deepEqual(ran, [1, 2, 3]);
  assert.deepEqual(s.calls, [20_000, 20_000]);
  assert.deepEqual(r.skipped.map((t) => t.source), ["S6", "S7"]);
  assert.equal(r.ran, 3);
  assert.ok(lines[3].startsWith("κύμα 4/4: ΠΑΡΑΛΕΙΦΘΗΚΕ"));
  assert.ok(lines[2].includes("στάση ΝΑΙ"));
});

// ── Με τον πραγματικό κύκλο του link-memo.mjs (planPrimary → resolveFair → finalizePrimary)
const BASE = Date.UTC(2026, 10, 30, 23, 0, 0);
const TODAY = Math.floor(BASE / 86_400_000);
const gn = (id) => `https://news.google.com/rss/articles/${id}?oc=5`;
const pub = (id) => `https://ekdotis.gr/${id.toLowerCase()}/`;
const xmlOf = (src) =>
  `<rss><channel>` +
  [1, 2].map((i) =>
    `<item><title>${src}-${i}</title><link>${gn(`${src}x${i}`)}</link>` +
    `<pubDate>${new Date(BASE - i * 3_600_000).toUTCString()}</pubDate></item>`).join("") +
  `</channel></rss>`;

test("ΤΟ ΠΕΡΙΣΤΑΤΙΚΟ ΤΗΣ 15:21Z: άρνηση στο κύμα 3 → οι πηγές των κυμάτων 1-2 φεύγουν με διεύθυνση εκδότη, του 4 ούτε D1 ούτε Google", async () => {
  const ctx = newRunContext(200);
  const memo = { v: 2, t: {} };
  const knownAsked = [];
  const resolveCalls = [];
  const out = {};
  const targets = T(8);
  const runWave = async (part, k) => {
    const plans = [];
    for (const t of part) {
      // Το ερώτημα Google του κύριου στόχου: στο κύμα 3 το Google αρνείται.
      if (k === 3) {
        markRefused(ctx);
        out[t.source] = null;
        continue;
      }
      plans.push(await planPrimary({
        source: t.source, xml: xmlOf(t.source), memo, today: TODAY,
        known: async (links) => { knownAsked.push(t.source); return new Set(); },
      }));
    }
    await resolveFair(plans, ctx, async (link) => {
      resolveCalls.push(link);
      return pub(link.match(/articles\/([^?]+)/)[1]);
    }, 1);
    for (const p of plans) out[p.source] = finalizePrimary(p, ctx, TODAY).xml;
  };
  const r = await runWaves({ targets, waves: 4, ctx, pauseMs: 20_000, sleep: sleeper(), runWave });
  for (const s of ["S0", "S1", "S2", "S3"]) {
    assert.ok(out[s].includes(`<link>${pub(`${s}x1`)}</link>`), s);
    assert.ok(!out[s].includes("news.google.com"), s);
  }
  assert.ok(!("S6" in out) && !("S7" in out));
  assert.deepEqual(knownAsked, ["S0", "S1", "S2", "S3"]);
  assert.equal(resolveCalls.length, 8);
  assert.equal(ctx.calls, 8);
  assert.deepEqual(r.skipped.map((t) => t.source), ["S6", "S7"]);
});

test("relay.mjs: οι κύριοι περνούν από τα κύματα, και το relay.yml ορίζει GN_WAVES και παύση", () => {
  const s = readFileSync(new URL("./relay.mjs", import.meta.url), "utf8");
  assert.match(s, /await runWaves\(\{/);
  assert.match(s, /runWave: \(part\) => relayPrimaries\(part, LOG\)/);
  assert.doesNotMatch(s, /^await relayPrimaries\(/m);
  const y = readFileSync(new URL("./.github/workflows/relay.yml", import.meta.url), "utf8");
  assert.match(y, /GN_WAVES: "4"/);
  assert.match(y, /GN_WAVE_PAUSE_MS: "20000"/);
  assert.match(y, /timeout-minutes: 12/);
});
