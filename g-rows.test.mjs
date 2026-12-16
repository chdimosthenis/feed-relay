// Τρέχει χωρίς καμία εξάρτηση:  node --test
// Χάρτης 8183 (σχέδιο 8182): γραμμές «G» για στόχους `gRow` (πηγές άρνησης). Ψεύτικοι αναλυτής
// και D1· κανένα αίτημα δικτύου.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  KEEP_GOOGLE,
  PENDING_G,
  hasRealTitle,
  memoKey,
  newRunContext,
  planPrimary,
  resolveFair,
  finalizePrimary,
} from "./link-memo.mjs";
import { payloadOf } from "./gn-gap.mjs";

const TODAY = 20000;
const BASE = TODAY * 86_400_000 + 12 * 3_600_000;
const gn = (id) => `https://news.google.com/rss/articles/${id}?oc=5`;
const pub = (id) => `https://ekdotis.gr/${id.toLowerCase()}/`;
const item = (id, title = `Τίτλος ${id} - Εκδότης`) =>
  `<item><title>${title}</title><link>${gn(id)}</link><pubDate>${new Date(BASE).toUTCString()}</pubDate>` +
  `<description>&lt;a href="${gn(id)}"&gt;x&lt;/a&gt;</description></item>`;
const feed = (...items) => `<?xml version="1.0"?><rss><channel><title>x</title>${items.join("")}</channel></rss>`;
const none = async () => new Set();

async function run({ xml, memo, gRows = true, resolve, known = none, budget = 50 }) {
  const ctx = newRunContext(budget);
  const plan = await planPrimary({ source: "S", xml, memo, today: TODAY, known, gRows });
  await resolveFair([plan], ctx, resolve, 1);
  return { r: finalizePrimary(plan, ctx, TODAY), ctx, plan };
}
const refuse = async () => {
  const e = new Error("429");
  e.refused = true;
  throw e;
};

test("τίτλος: «- domain» και κενός δεν μετρούν", () => {
  assert.equal(hasRealTitle("Κάτι συνέβη - Εκδότης"), true);
  assert.equal(hasRealTitle("- ekdotis.gr"), false);
  assert.equal(hasRealTitle(""), false);
});

test("gRow, άρνηση Google: το άλυτο ΦΕΥΓΕΙ με Google και η μνήμη το γράφει «P»", async () => {
  const memo = { v: 2, t: {} };
  const { r, ctx } = await run({ xml: feed(item("A")), memo, resolve: refuse });
  assert.match(r.xml, /news\.google\.com\/rss\/articles\/A/);
  assert.equal(r.held, 0);
  assert.equal(r.gSent, 1);
  assert.equal(ctx.gSent, 1);
  assert.equal(memo.t.S[memoKey(gn("A"))][0], PENDING_G);
});

test("ΧΩΡΙΣ gRow (κάθε άλλη πηγή): το Ε1 μένει, το άλυτο ΔΕΝ φεύγει", async () => {
  const memo = { v: 2, t: {} };
  const { r } = await run({ xml: feed(item("A")), memo, gRows: false, resolve: refuse });
  assert.doesNotMatch(r.xml, /<item>/);
  assert.equal(r.held, 1);
  assert.equal(memo.t.S?.[memoKey(gn("A"))], undefined);
});

test("gRow χωρίς τίτλο: δεν φεύγει (Ε1)", async () => {
  const memo = { v: 2, t: {} };
  const { r } = await run({ xml: feed(item("A", "- ekdotis.gr")), memo, resolve: refuse });
  assert.equal(r.held, 1);
  assert.equal(r.gSent, 0);
});

test("ΤΟ ΖΗΤΟΥΜΕΝΟ: «P» που λύνεται φεύγει με τη διεύθυνση του εκδότη ΚΑΙ <gn> = ο ίδιος σύνδεσμος", async () => {
  const memo = { v: 2, t: { S: { [memoKey(gn("A"))]: [PENDING_G, TODAY - 1] } } };
  const { r, ctx } = await run({ xml: feed(item("A")), memo, resolve: async (l) => pub(l.match(/articles\/([^?]+)/)[1]) });
  assert.match(r.xml, /<link>https:\/\/ekdotis\.gr\/a\/<\/link>/);
  assert.match(r.xml, /<gn>https:\/\/news\.google\.com\/rss\/articles\/A\?oc=5<\/gn><\/item>/);
  assert.equal(r.gUpgraded, 1);
  assert.equal(ctx.gUpgraded, 1);
  assert.deepEqual(memo.t.S[memoKey(gn("A"))], [pub("A"), TODAY]);
});

test("«P» που δεν λύθηκε: ξαναφεύγει με Google (ο Worker το ξέρει), χωρίς <gn>", async () => {
  const memo = { v: 2, t: { S: { [memoKey(gn("A"))]: [PENDING_G, TODAY - 1] } } };
  const { r } = await run({ xml: feed(item("A")), memo, resolve: refuse });
  assert.match(r.xml, /articles\/A/);
  assert.doesNotMatch(r.xml, /<gn>/);
  assert.equal(memo.t.S[memoKey(gn("A"))][0], PENDING_G);
});

test("«P» μπαίνει ΤΕΛΕΥΤΑΙΟ: με ταβάνι 1 λύνεται πρώτα το ζωντανό νέο", async () => {
  const memo = { v: 2, t: { S: { [memoKey(gn("OLD"))]: [PENDING_G, TODAY - 1] } } };
  const asked = [];
  const { r } = await run({
    xml: feed(item("OLD"), item("NEW")),
    memo,
    budget: 1,
    resolve: async (l) => (asked.push(l), pub("x")),
  });
  assert.deepEqual(asked, [gn("NEW")]);
  assert.equal(r.gUpgraded, 0);
});

test("η D1 έχει ήδη τον σύνδεσμο (παλιό «G»): μένει «G», όχι «P», καμία αλλαγή", async () => {
  const memo = { v: 2, t: {} };
  const { r } = await run({ xml: feed(item("A")), memo, resolve: refuse, known: async (ls) => new Set(ls) });
  assert.equal(memo.t.S[memoKey(gn("A"))][0], KEEP_GOOGLE);
  assert.equal(r.gSent, 0);
});

test("payloadOf: το <gn> μόνο όταν υπάρχει", () => {
  const x = payloadOf([{ t: "a", u: pub("A"), at: BASE, g: gn("A") }, { t: "b", u: pub("B"), at: BASE }]);
  assert.equal((x.match(/<gn>/g) ?? []).length, 1);
  assert.match(x, /<gn>https:\/\/news\.google\.com\/rss\/articles\/A\?oc=5<\/gn>/);
});

test("περίσσευμα: «P» που λύνεται εκεί φεύγει κι αυτό με <gn>", async () => {
  const { spareLive } = await import("./gn-spare.mjs");
  const key = memoKey(gn("A"));
  const plan = { source: "S", entries: { [key]: [PENDING_G, TODAY] }, queue: [{ link: gn("A"), key, title: "Τίτλος A", at: BASE, late: true }] };
  const ctx = newRunContext(5);
  const posted = [];
  const r = await spareLive({ plans: [plan], ctx, today: TODAY, resolve: async () => pub("A"), post: async (s, p) => posted.push(p) });
  assert.equal(r.sent, 1);
  assert.match(posted[0], /<gn>https:\/\/news\.google\.com\/rss\/articles\/A\?oc=5<\/gn>/);
  assert.deepEqual(plan.entries[key], [pub("A"), TODAY]);
  assert.equal(ctx.gUpgraded, 1);
});
