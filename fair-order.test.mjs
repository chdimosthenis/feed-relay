// Τρέχει χωρίς καμία εξάρτηση:  node --test
//
// Χάρτης 7290/7293 (30/11/2026): κυκλική ανάλυση των κύριων στόχων Google News,
// χωρίς απώλεια χωρητικότητας. Ίδιο ταβάνι, ίδια στάση, κανένα επιπλέον αίτημα.
// Δες fair-order.mjs και link-memo.mjs (`resolveFair`).
//
// ⛔ Κανόνας 7155: το δίκτυο είναι μπλοκαρισμένο σε ΟΛΟ το αρχείο (και στο κόκκινο
// τρέξιμο), με μέτρηση κλήσεων που στο τέλος πρέπει να είναι 0. Ο αναλυτής και η
// D1 είναι ψεύτικοι και περνούν ως παράμετροι.

import { test, after } from "node:test";
import assert from "node:assert/strict";
import { fairOrder, runPool, ROTATE_STRIDE } from "./fair-order.mjs";
import {
  newRunContext,
  planPrimary,
  resolveFair,
  finalizePrimary,
  resolvePrimaryLinks,
} from "./link-memo.mjs";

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

function fakeResolver(refuseAfter = Infinity) {
  const fn = async (link) => {
    fn.calls++;
    if (fn.calls > refuseAfter) {
      const e = new Error("Google HTTP 429");
      e.refused = true;
      throw e;
    }
    return link.replace("news.google.com/rss/articles", "ekdotis.gr");
  };
  fn.calls = 0;
  return fn;
}
const noneKnown = async () => new Set();

// 55 κύριοι (όσοι σήμερα), ανακατεμένοι με 75 στόχους εκδότη όπως στο targets.json.
const PRIMARIES = Array.from({ length: 55 }, (_, i) => ({ source: `p${i}`, url: gnUrl(`p${i}`) }));
const TARGETS = [];
for (let i = 0; i < 130; i++) {
  if (i % 2 === 0 && i / 2 < 55) TARGETS.push(PRIMARIES[i / 2]);
  else TARGETS.push({ source: `e${i}`, url: `https://e${i}.gr/feed/` });
}

/** ΤΟ ΝΕΟ: όπως το relayPrimaries, σχέδιο ανά πηγή, μία κυκλική ανάλυση, κλείσιμο. */
async function runNew({ runNumber, demand, refuseAfter }) {
  const ctx = newRunContext(CAP);
  const memo = { v: 2, t: {} };
  const resolve = fakeResolver(refuseAfter);
  const prim = fairOrder(TARGETS, runNumber).filter((t) => t.url.includes("news.google.com"));
  const plans = [];
  for (const t of prim) {
    plans.push(await planPrimary({ source: t.source, xml: feed(t.source, demand(t.source)), memo, today: TODAY, known: noneKnown }));
  }
  await resolveFair(plans, ctx, resolve, 4);
  const served = new Map(plans.map((p) => [p.source, finalizePrimary(p, ctx, TODAY).resolved]));
  return { ctx, served, calls: resolve.calls };
}

/** ΤΟ ΠΑΛΙΟ: κάθε κύριος με τη σειρά, όλη του η ουρά από το κοινό ταβάνι. */
async function runOld({ demand }) {
  const ctx = newRunContext(CAP);
  const memo = { v: 2, t: {} };
  const resolve = fakeResolver();
  const served = new Map();
  for (const t of PRIMARIES) {
    const r = await resolvePrimaryLinks({ source: t.source, xml: feed(t.source, demand(t.source)), memo, ctx, today: TODAY, resolve, known: noneKnown, concurrency: 1 });
    served.set(t.source, r.resolved);
  }
  return { served };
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

test("fairOrder: ντετερμινιστικό, run 0 ή μη αριθμός = η παλιά σειρά, βήμα 23", () => {
  assert.deepEqual(fairOrder(TARGETS, 0), TARGETS);
  assert.deepEqual(fairOrder(TARGETS, NaN), TARGETS);
  assert.deepEqual(fairOrder(TARGETS, 1234), fairOrder(TARGETS, 1234));
  assert.equal(ROTATE_STRIDE, 23);
  assert.equal(fairOrder(TARGETS, 1).find((t) => t.url.includes("news.google.com")).source, "p23");
});

test("runPool: όλα, με τη σειρά, το πολύ n ταυτόχρονα", async () => {
  let live = 0;
  let peak = 0;
  const out = await runPool([1, 2, 3, 4, 5, 6, 7], 3, async (x) => {
    live++;
    peak = Math.max(peak, live);
    await new Promise((r) => setTimeout(r, 1));
    live--;
    return x * 10;
  });
  assert.deepEqual(out, [10, 20, 30, 40, 50, 60, 70]);
  assert.ok(peak <= 3);
});

test("ΧΩΡΙΣ ΑΠΩΛΕΙΑ: όταν η ζήτηση χωρά στο ταβάνι, αναλύονται ΟΛΑ (μία πηγή με 25 + 54 με 2 = 133)", async () => {
  const demand = (s) => (s === "p0" ? 25 : 2);
  const { served, calls, ctx } = await runNew({ runNumber: 7, demand });
  assert.equal(served.get("p0"), 25, "η μεγάλη πηγή δεν κόβεται σε μερίδιο");
  for (const [s, v] of served) if (s !== "p0") assert.equal(v, 2);
  assert.equal(calls, 133);
  assert.equal(ctx.keptCap, 0);
});

test("ΧΩΡΙΣ ΑΠΩΛΕΙΑ: όταν η ζήτηση ξεπερνά το ταβάνι, χρησιμοποιούνται ΑΚΡΙΒΩΣ 200 και ΟΛΟΙ οι 55 εξυπηρετούνται στο ίδιο run", async () => {
  const { served, calls, ctx } = await runNew({ runNumber: 3, demand: () => 25 });
  assert.equal(calls, CAP);
  assert.equal(ctx.calls, CAP);
  const v = [...served.values()];
  assert.equal(v.reduce((a, b) => a + b, 0), CAP);
  assert.ok(Math.min(...v) >= 3 && Math.max(...v) <= 4, "max-min: 3 ή 4 η καθεμία");
  assert.equal(ctx.keptCap, 55 * 25 - CAP);
});

test("ΜΙΚΤΟ: όσες έχουν λίγα παίρνουν όλα, οι μεγάλες μοιράζονται τα υπόλοιπα, κανένα κενό", async () => {
  const demand = (s) => (Number(s.slice(1)) % 5 === 0 ? 25 : 1); // 11 μεγάλες, 44 μικρές
  const { served, calls } = await runNew({ runNumber: 11, demand });
  for (const [s, v] of served) if (demand(s) === 1) assert.equal(v, 1);
  assert.equal(calls, CAP);
  const big = [...served].filter(([s]) => demand(s) === 25).map(([, v]) => v);
  assert.equal(big.reduce((a, b) => a + b, 0), CAP - 44);
  assert.ok(Math.max(...big) - Math.min(...big) <= 1);
});

test("ΣΤΑΣΗ στην 15η: καμία κλήση μετά την άρνηση, 15 διαφορετικές πηγές, και η αφετηρία κινείται ανά run", async () => {
  const firsts = [];
  for (let r = 1; r <= 3; r++) {
    const { calls, served, ctx } = await runNew({ runNumber: r, demand: () => 25, refuseAfter: 15 });
    // Η 16η είναι η πρώτη άρνηση· με 4 ταυτόχρονες, ως 3 ακόμη ήταν ήδη σε πτήση
    // (ίδια συμπεριφορά με τον παλιό κώδικα). Καμία ΝΕΑ κλήση μετά την άρνηση.
    assert.ok(calls >= 16 && calls <= 15 + 4, `κλήσεις ${calls}`);
    assert.ok(ctx.refused);
    assert.equal([...served.values()].filter((v) => v > 0).length, 15, "μία ανά πηγή, όχι 15 σε μία");
    firsts.push([...served].find(([, v]) => v > 0)[0]);
  }
  assert.equal(new Set(firsts).size, 3);
});

test("ΜΑΡΤΥΡΑΣ ΤΟΥ ΠΑΛΙΟΥ: με τη σειρά και όλη την ουρά, 8 πηγές τρώνε το ταβάνι και 47 μένουν στο 0", async () => {
  const { served } = await runOld({ demand: () => 25 });
  assert.equal([...served.values()].filter((v) => v > 0).length, 8);
});
