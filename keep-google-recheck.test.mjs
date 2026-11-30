// Τρέχει χωρίς καμία εξάρτηση:  node --test
//
// 2Α (Ζ5, 30/11/2026, χάρτης 7405/7406): το «G» της μνήμης ξαναρωτιέται στη D1 σε
// κάθε run. Σύνδεσμος Google φεύγει ΜΟΝΟ αν η D1 τον έχει σε αυτό το run.
//
// ⛔ Κανόνας 7155: το δίκτυο είναι μπλοκαρισμένο σε ΟΛΟ το αρχείο. Η D1 και ο
// αναλυτής είναι ενέσιμοι και ψεύτικοι· κάθε κλήση του `fetch` μετριέται και το
// σύνολο πρέπει να είναι 0 στο τέλος.

import { test, after } from "node:test";
import assert from "node:assert/strict";
import {
  KEEP_GOOGLE,
  RESOLVE_WINDOW,
  memoKey,
  newRunContext,
  resolvePrimaryLinks,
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

const BASE = Date.UTC(2026, 10, 30, 21, 0, 0);
const TODAY = Math.floor(BASE / 86_400_000);
const SRC = "Εκδότης";
const gn = (id) => `https://news.google.com/rss/articles/${id}?oc=5`;
const pub = (id) => `https://ekdotis.gr/${id.toLowerCase()}/`;
const item = (id, hoursAgo) =>
  `<item><title>Τίτλος ${id}</title><link>${gn(id)}</link>` +
  `<guid isPermaLink="false">${id}</guid>` +
  `<pubDate>${new Date(BASE - hoursAgo * 3_600_000).toUTCString()}</pubDate>` +
  `<description>&lt;a href="${gn(id)}"&gt;${id}&lt;/a&gt;</description></item>`;
const feed = (...items) => `<?xml version="1.0"?><rss><channel><title>x</title>${items.join("")}</channel></rss>`;

function fakeResolver(how = () => "ok") {
  const calls = [];
  const fn = async (link) => {
    calls.push(link);
    const id = link.match(/articles\/([^?]+)/)[1];
    const b = how(id);
    if (b === "null") return null;
    return pub(id);
  };
  fn.calls = calls;
  return fn;
}
function fakeD1(ids = [], { down = false } = {}) {
  const asked = [];
  const fn = async (links) => {
    asked.push([...links]);
    if (down) throw new Error("known-urls HTTP 503");
    return new Set(links.filter((l) => ids.some((id) => l === gn(id))));
  };
  fn.asked = asked;
  return fn;
}
/** Μνήμη όπου τα `ids` είναι «G» (η D1 τα είχε με Google σε παλιότερο run). */
const memoWithG = (ids) => ({
  v: 2,
  t: { [SRC]: Object.fromEntries(ids.map((id) => [memoKey(gn(id)), [KEEP_GOOGLE, TODAY - 1]])) },
});
const run = (xml, memo, resolve, known, ctx = newRunContext(100)) =>
  resolvePrimaryLinks({ source: SRC, xml, memo, ctx, today: TODAY, resolve, known, concurrency: 1 });
const googleLinks = (xml) => (xml.match(/<link>https:\/\/news\.google\.com[^<]*<\/link>/g) ?? []).length;

test("2Α (1): «G» που η D1 ΔΕΝ έχει πια → κανένας σύνδεσμος Google, μπαίνει στην ουρά και λύνεται στον εκδότη", async () => {
  const memo = memoWithG(["X"]);
  const r0 = fakeResolver();
  const d1 = fakeD1([]);
  const ctx = newRunContext(100);
  const r = await run(feed(item("X", 1)), memo, r0, d1, ctx);
  assert.deepEqual(d1.asked, [[gn("X")]]);
  assert.deepEqual(r0.calls, [gn("X")]);
  assert.equal(googleLinks(r.xml), 0);
  assert.ok(r.xml.includes(`<link>${pub("X")}</link>`));
  assert.equal(memo.t[SRC][memoKey(gn("X"))][0], pub("X"));
  assert.equal(r.recheck, 1);
  assert.equal(r.recheckGone, 1);
  assert.equal(ctx.recheckGone, 1);
});

test("2Α (1β): «G» που χάθηκε και ΔΕΝ λύνεται → μένει πίσω (Ε1), και η μνήμη δεν το ξαναγράφει «G»", async () => {
  const memo = memoWithG(["X"]);
  const r = await run(feed(item("X", 1)), memo, fakeResolver(() => "null"), fakeD1([]));
  assert.equal(googleLinks(r.xml), 0);
  assert.equal(r.held, 1);
  assert.equal(memo.t[SRC][memoKey(gn("X"))], undefined);
});

test("2Α (2): «G» που η D1 έχει → ίδιο με πριν: φεύγει με Google, κανένα αίτημα στο Google", async () => {
  const memo = memoWithG(["X"]);
  const r0 = fakeResolver();
  const d1 = fakeD1(["X"]);
  const xml = feed(item("X", 1));
  const r = await run(xml, memo, r0, d1);
  assert.equal(d1.asked.length, 1);
  assert.equal(r0.calls.length, 0);
  assert.equal(r.xml, xml);
  assert.equal(memo.t[SRC][memoKey(gn("X"))][0], KEEP_GOOGLE);
  assert.equal(memo.t[SRC][memoKey(gn("X"))][1], TODAY);
  assert.equal(r.recheckGone, 0);
});

test("2Α (3): η D1 δεν απαντά → κανένα «G» στο φορτίο, καμία ανάλυση, η μνήμη μένει «G»", async () => {
  const memo = memoWithG(["X", "Y"]);
  const r0 = fakeResolver();
  const r = await run(feed(item("X", 1), item("Y", 2)), memo, r0, fakeD1([], { down: true }));
  assert.equal(r.checkFailed, true);
  assert.equal(r0.calls.length, 0);
  assert.equal(googleLinks(r.xml), 0);
  assert.equal(r.held, 2);
  assert.equal(memo.t[SRC][memoKey(gn("X"))][0], KEEP_GOOGLE);
  assert.equal(memo.t[SRC][memoKey(gn("Y"))][0], KEEP_GOOGLE);
});

test("2Α (4): σενάριο Ε4 — 5 «G» που σβήστηκαν από τη D1 → 0 σύνδεσμοι Google στην έξοδο, 1 ερώτημα D1", async () => {
  const ids = ["P1", "P2", "P3", "P4", "P5"];
  const memo = memoWithG(ids);
  const d1 = fakeD1([]);
  const r0 = fakeResolver();
  const r = await run(feed(...ids.map((id, i) => item(id, i + 1))), memo, r0, d1);
  assert.equal(d1.asked.length, 1);
  assert.equal(googleLinks(r.xml), 0);
  assert.equal(r0.calls.length, 5);
  assert.equal(r.recheckGone, 5);
  for (const id of ids) assert.ok(r.xml.includes(`<link>${pub(id)}</link>`));
});

test("2Α (5): «G» πέρα από το παράθυρο δεν ελέγχεται, άρα ΔΕΝ φεύγει (θα ανέβαινε στα 25 του Worker)", async () => {
  const ids = Array.from({ length: RESOLVE_WINDOW + 1 }, (_, i) => `G${i}`);
  const memo = memoWithG(ids);
  const d1 = fakeD1(ids);
  const r = await run(feed(...ids.map((id, i) => item(id, i + 1))), memo, fakeResolver(), d1);
  assert.equal(d1.asked[0].length, RESOLVE_WINDOW);
  assert.equal(googleLinks(r.xml), RESOLVE_WINDOW);
  assert.ok(!r.xml.includes(`<guid isPermaLink="false">G${RESOLVE_WINDOW}</guid>`));
  // Μένει στη μνήμη: αν ανέβει στο παράθυρο, θα ελεγχθεί τότε.
  assert.equal(memo.t[SRC][memoKey(gn(`G${RESOLVE_WINDOW}`))][0], KEEP_GOOGLE);
});
