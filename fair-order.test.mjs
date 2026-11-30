// Τρέχει χωρίς καμία εξάρτηση:  node --test
//
// Χάρτης 7290 (30/11/2026): δικαιοσύνη στη σειρά ανάλυσης των κύριων στόχων Google
// News. Ίδιο ταβάνι, ίδια στάση, κανένα επιπλέον αίτημα. Δες fair-order.mjs.
//
// ⛔ Κανόνας 7155: το δίκτυο είναι μπλοκαρισμένο σε ΟΛΟ το αρχείο (και στο κόκκινο
// τρέξιμο), με μέτρηση κλήσεων που στο τέλος πρέπει να είναι 0. Ο αναλυτής και η
// D1 είναι ψεύτικοι και περνούν ως παράμετροι.

import { test, after } from "node:test";
import assert from "node:assert/strict";
import { fairOrder, shareFrom, DEFAULT_SHARE, ROTATE_STRIDE } from "./fair-order.mjs";
import { newRunContext, resolvePrimaryLinks } from "./link-memo.mjs";

let netCalls = 0;
const realFetch = globalThis.fetch;
globalThis.fetch = () => {
  netCalls++;
  throw new Error("δίκτυο απαγορευμένο σε τεστ (7155)");
};
after(() => {
  globalThis.fetch = realFetch;
  assert.equal(netCalls, 0, "κανένα αίτημα δικτύου");
});

const CAP = 200;
const TODAY = 20_000;
const gnUrl = (s) => `https://news.google.com/rss/search?q=site%3A${s}`;
const gl = (s, i) => `https://news.google.com/rss/articles/${s}-${i}?oc=5`;
const feed = (s, n) =>
  `<?xml version="1.0"?><rss><channel>` +
  Array.from({ length: n }, (_, i) =>
    `<item><title>Τίτλος ${s} ${i} - ${s}</title><link>${gl(s, i)}</link>` +
    `<guid isPermaLink="false">${s}-${i}</guid><source url="https://${s}.gr">${s}</source></item>`,
  ).join("") +
  `</channel></rss>`;

/** Ένα run του relay για τους κύριους στόχους, σειριακά όπως η χειρότερη περίπτωση. */
async function simulateRun({ targets, runNumber, share, refuseAfter = Infinity, freshPer = 25 }) {
  const ctx = newRunContext(CAP);
  const memo = { v: 2, t: {} };
  let calls = 0;
  const resolve = async (link) => {
    calls++;
    if (calls > refuseAfter) {
      const e = new Error("Google HTTP 429");
      e.refused = true;
      throw e;
    }
    return link.replace("news.google.com/rss/articles", "ekdotis.gr");
  };
  const known = async () => new Set();
  const served = new Map();
  for (const t of fairOrder(targets, runNumber)) {
    if (!/^https:\/\/news\.google\.com\//.test(t.url)) continue;
    const r = await resolvePrimaryLinks({
      source: t.source, xml: feed(t.source, freshPer), memo, ctx, today: TODAY,
      resolve, known, concurrency: 1, share,
    });
    served.set(t.source, r.resolved);
  }
  return { ctx, served, calls };
}

// 55 κύριοι (όσοι σήμερα), ανακατεμένοι με 75 στόχους εκδότη όπως στο targets.json.
const PRIMARIES = Array.from({ length: 55 }, (_, i) => ({ source: `p${i}`, url: gnUrl(`p${i}`) }));
const TARGETS = [];
for (let i = 0; i < 130; i++) {
  if (i % 130 < 55 * 2 && i % 2 === 0 && PRIMARIES[i / 2]) TARGETS.push(PRIMARIES[i / 2]);
  else TARGETS.push({ source: `e${i}`, url: `https://e${i}.gr/feed/` });
}

test("fairOrder: οι μη κύριοι κρατούν τις θέσεις τους, οι κύριοι είναι μετάθεση του εαυτού τους", () => {
  for (const r of [0, 1, 2, 77, 5000]) {
    const out = fairOrder(TARGETS, r);
    assert.equal(out.length, TARGETS.length);
    TARGETS.forEach((t, i) => {
      if (!t.url.includes("news.google.com")) assert.equal(out[i], t);
    });
    const a = out.filter((t) => t.url.includes("news.google.com")).map((t) => t.source).sort();
    assert.deepEqual(a, PRIMARIES.map((t) => t.source).sort());
  }
});

test("fairOrder: ντετερμινιστικό, και run 0 ή μη αριθμός = η παλιά σειρά", () => {
  assert.deepEqual(fairOrder(TARGETS, 0), TARGETS);
  assert.deepEqual(fairOrder(TARGETS, NaN), TARGETS);
  assert.deepEqual(fairOrder(TARGETS, 1234), fairOrder(TARGETS, 1234));
  assert.notDeepEqual(fairOrder(TARGETS, 1), TARGETS);
  // βήμα 23 πάνω σε 55: η πρώτη θέση του run 1 είναι ο κύριος 23
  assert.equal(fairOrder(TARGETS, 1).find((t) => t.url.includes("news.google.com")).source, "p23");
});

test("shareFrom: ακέραιος ≥1, αλλιώς προεπιλογή 8· βήμα 23 ≤ ⌊200/8⌋", () => {
  assert.equal(shareFrom(undefined), DEFAULT_SHARE);
  assert.equal(shareFrom("0"), DEFAULT_SHARE);
  assert.equal(shareFrom("x"), DEFAULT_SHARE);
  assert.equal(shareFrom("5"), 5);
  assert.equal(DEFAULT_SHARE, 8);
  assert.ok(ROTATE_STRIDE <= Math.floor(CAP / DEFAULT_SHARE));
});

test("ΤΟ ΣΥΜΠΤΩΜΑ ΤΗΣ 30/11: ίδιο ταβάνι, κανένα αίτημα πάνω από 200, μερίδιο ≤8 ανά πηγή", async () => {
  const { ctx, served, calls } = await simulateRun({ targets: TARGETS, runNumber: 0, share: DEFAULT_SHARE });
  assert.ok(calls <= CAP);
  assert.equal(ctx.calls, calls);
  for (const v of served.values()) assert.ok(v <= DEFAULT_SHARE);
  // ⌊200/8⌋ = 25 πηγές εξυπηρετούνται, όχι 8
  assert.equal([...served.values()].filter((v) => v > 0).length, 25);
  assert.ok(ctx.keptShare > 0, "η αιτία «μερίδιο» μετριέται χωριστά");
});

test("Η ΕΓΓΥΗΣΗ: σε οποιαδήποτε 3 διαδοχικά runs χωρίς στάση, και οι 55 παίρνουν ≥1 ανάλυση", async () => {
  for (const start of [1, 2, 3, 10, 54, 55, 1000, 46387]) {
    const got = new Set();
    for (let r = start; r < start + 3; r++) {
      const { served } = await simulateRun({ targets: TARGETS, runNumber: r, share: DEFAULT_SHARE });
      for (const [s, v] of served) if (v > 0) got.add(s);
    }
    assert.equal(got.size, 55, `runs ${start}..${start + 2}: ${55 - got.size} χωρίς ανάλυση`);
  }
});

test("με στάση της Google στην 15η ανάλυση: καμία κλήση μετά την άρνηση, και η αφετηρία κινείται", async () => {
  const firsts = [];
  for (let r = 1; r <= 3; r++) {
    const { calls, served, ctx } = await simulateRun({ targets: TARGETS, runNumber: r, share: DEFAULT_SHARE, refuseAfter: 15 });
    assert.equal(calls, 16, "η 16η είναι η άρνηση, μετά τίποτα");
    assert.ok(ctx.refused);
    firsts.push([...served].find(([, v]) => v > 0)[0]);
  }
  assert.equal(new Set(firsts).size, 3, "κάθε run ξεκινά από άλλη πηγή");
});

test("ΜΑΡΤΥΡΑΣ ΤΟΥ ΠΑΛΙΟΥ: χωρίς μερίδιο και χωρίς περιστροφή, το τέλος της λίστας λιμοκτονεί για πάντα", async () => {
  const got = new Set();
  for (let r = 1; r <= 3; r++) {
    const { served } = await simulateRun({ targets: TARGETS, runNumber: 0, share: Infinity });
    for (const [s, v] of served) if (v > 0) got.add(s);
  }
  // 200 / 25 = 8 πηγές, πάντα οι ίδιες
  assert.equal(got.size, 8);
});
