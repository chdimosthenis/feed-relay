import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { GAPS, dayUrl, enqueue, gapLine, isArticleUrl, loadGap, parsePlan, payloadOf, runGap } from "./gn-gap.mjs";
import { isLateTitle, memoKey, newRunContext, planPrimary, resolveFair } from "./link-memo.mjs";

const L = (n) => `https://news.google.com/rss/articles/${n}?oc=5`;
const AT = Date.parse("2026-12-11T10:00:00Z");
const it = (n, title = `Άρθρο αριθμός ${n}`, at = AT + n * 60000, src = "https://www.liberal.gr") =>
  `<item><title>${title} - Liberal.gr</title><link>${L(n)}</link><pubDate>${new Date(at).toUTCString()}</pubDate><source url="${src}">Liberal.gr</source></item>`;
const feed = (...items) => `<rss><channel>${items.join("")}</channel></rss>`;
const many = (k) => feed(...Array.from({ length: k }, (_, i) => it(i + 1)));
const refused = () => Object.assign(new Error("Google HTTP 429"), { refused: true });
const fresh = () => loadGap("δεν-υπάρχει.json");
function world(over = {}) {
  const w = { asked: [], resolved: [], posts: [] };
  w.args = {
    state: fresh(), plan: parsePlan("Liberal.gr|2026-12-11"), perRun: 20, maxTotal: 20,
    ctx: newRunContext(200), memo: { v: 2, t: {} }, today: 1,
    ask: async (u) => (w.asked.push(u), many(45)),
    resolve: async (l) => (w.resolved.push(l), `https://www.liberal.gr/politiki/a-${w.resolved.length}?x=1&y=2`),
    post: async (s, p) => void w.posts.push([s, p]),
    ...over,
  };
  return w;
}

test("ΔΟΚΙΜΗ: ένα ερώτημα, 20 αναλύσεις, 20 άρθρα· στο επόμενο run τίποτα", async () => {
  const w = world();
  const r = await runGap(w.args);
  assert.deepEqual([w.asked.length, w.resolved.length, r.sent, w.args.state.sent], [1, 20, 20, 20]);
  assert.equal(w.posts.length, 1);
  assert.equal(w.args.state.queue.length, 25);
  const r2 = await runGap({ ...w.args, ctx: newRunContext(200) });
  assert.equal(r2.ran, false);
  assert.deepEqual([w.asked.length, w.resolved.length], [1, 20]);
});

test("μεγαλύτερο όριο μετά τη δοκιμή: συνεχίζει από την ουρά, καμία δεύτερη ερώτηση ή ανάλυση", async () => {
  const w = world();
  await runGap(w.args);
  await runGap({ ...w.args, maxTotal: 1000, perRun: 40, ctx: newRunContext(200) });
  assert.equal(w.asked.length, 1);
  assert.equal(new Set(w.resolved).size, 45);
  assert.equal(w.resolved.length, 45);
  assert.equal(w.args.state.sent, 45);
});

test("η ζωντανή ύλη προηγείται: άρνηση, γεμάτο ταβάνι ή τίποτα περισσευούμενο ⇒ κανένα αίτημα", async () => {
  for (const c of [{ refused: true }, { keptCap: 3 }, { budget: 0 }]) {
    const w = world({ ctx: { ...newRunContext(200), ...c } });
    const r = await runGap(w.args);
    assert.equal(r.ran, false);
    assert.deepEqual([w.asked.length, w.resolved.length, w.posts.length], [0, 0, 0]);
  }
  const w = world({ ctx: { ...newRunContext(200), budget: 7 } });
  await runGap(w.args);
  assert.equal(w.resolved.length, 7);
});

test("άρνηση στο ερώτημα: καμία ανάλυση, η ημέρα μένει για άλλο run", async () => {
  const w = world({ ask: async () => { throw refused(); } });
  const r = await runGap(w.args);
  assert.equal(r.refused, true);
  assert.deepEqual([w.resolved.length, Object.keys(w.args.state.asked).length], [0, 0]);
});

test("άρνηση στην 4η ανάλυση: στάση, ό,τι λύθηκε στέλνεται, τα υπόλοιπα μένουν", async () => {
  let n = 0;
  const w = world({ resolve: async () => { if (++n === 4) throw refused(); return `https://www.liberal.gr/politiki/${n}`; } });
  const r = await runGap(w.args);
  assert.deepEqual([n, r.sent, r.refused, w.args.state.queue.length], [4, 3, true, 42]);
});

test("αποτυχία αποστολής: μένουν με τη διεύθυνση, χωρίς δεύτερη ανάλυση", async () => {
  const w = world({ post: async () => { throw new Error("502"); } });
  await runGap(w.args);
  assert.equal(w.args.state.sent, 0);
  assert.equal(w.args.state.queue.filter((q) => q.u).length, 20);
  const r = await runGap({ ...w.args, perRun: 1, post: async () => {}, ctx: newRunContext(200) });
  assert.equal(r.sent, 20);
});

test("φίλτρα: κεφαλαία στο τέλος, ξένη πηγή, έξω από το κενό, γνωστά, ίδιος τίτλος", () => {
  const s = fresh();
  const c = enqueue(s, parsePlan("Liberal.gr|2026-12-11")[0], feed(
    it(1), it(2, "ΠΡΟΫΠΟΛΟΓΙΣΜΟΣ"), it(3, "Ξένο άρθρο εδώ", AT, "https://www.naftemporiki.gr"),
    it(4, "Πριν από το κενό", Date.parse("2026-12-09T18:00:00Z")), it(5, "Μετά το κενό", Date.parse("2026-12-13T11:00:00Z")),
    it(6, "Γνωστό στη ζωντανή"), it(7, "Άρθρο  αριθμός 1!")), { [memoKey(L(6))]: ["u", 1] });
  assert.deepEqual(c, { items: 7, queued: 2, late: 1, outside: 3, known: 2 });
  assert.equal(s.queue[0].at, AT + 60000);
});

test("διεύθυνση που δεν είναι άρθρο ή δεν είναι του εκδότη: δεν στέλνεται", async () => {
  const urls = ["https://www.liberal.gr/etiketes/x-1", "https://allo.gr/a", "https://www.liberal.gr/politiki/ok"];
  let i = 0;
  const w = world({ ask: async () => many(3), resolve: async () => urls[i++] });
  const r = await runGap(w.args);
  assert.deepEqual([r.sent, r.skipped, w.args.state.queue.length], [1, 2, 0]);
  assert.equal(isArticleUrl("https://athina984.gr/2026/12/05/titlos/", "Athina 9.84"), true);
  assert.equal(isArticleUrl("https://allaboutaris.gr/category/mpasket/", "All About Aris"), false);
});

test("όλα κεφαλαία: τελευταία, όχι έξω· μόνο για τη Liberal", async () => {
  assert.equal(isLateTitle("Liberal.gr", "ΠΡΟΫΠΟΛΟΓΙΣΜΟΣ - Liberal.gr"), true);
  assert.equal(isLateTitle("Liberal.gr", "ΗΠΑ: Νέοι δασμοί - Liberal.gr"), false);
  assert.equal(isLateTitle("All About Aris", "ΑΡΗΣ - allaboutaris.gr"), false);
  const w = world({ ask: async () => feed(it(1, "ΤΑΝΚΕΡ"), it(2), it(3)), maxTotal: 100 });
  await runGap(w.args);
  assert.deepEqual(w.resolved, [L(2), L(3), L(1)]);
});

test("ζωντανή λωρίδα: τα κεφαλαία της Liberal μετά από ΟΛΕΣ τις πηγές, και κόβονται πρώτα από το ταβάνι", async () => {
  const memo = { v: 2, t: {} };
  const known = async () => new Set();
  const plans = [
    await planPrimary({ source: "Liberal.gr", xml: feed(it(9, "ΤΑΝΚΕΡ"), it(8, "ΥΠΟΚΛΟΠΕΣ"), it(1)), memo, today: 1, known }),
    await planPrimary({ source: "Makeleio", xml: feed(it(5), it(4, "ΟΛΑ ΚΕΦΑΛΑΙΑ"), it(3)), memo, today: 1, known }),
  ];
  const asked = [];
  const ctx = newRunContext(5);
  await resolveFair(plans, ctx, async (l) => (asked.push(l), "https://x.gr/a"), 1);
  assert.deepEqual(asked, [L(1), L(5), L(4), L(3), L(9)]);
  assert.equal(plans[0].queue.length, 1);
});

test("φορτίο: διεύθυνση εκδότη, ημερομηνία του Google, καμία του Google", () => {
  const p = payloadOf([{ t: "Α &amp; Β - Liberal.gr", u: "https://www.liberal.gr/a?x=1&y=2", at: AT }]);
  assert.match(p, /<link>https:\/\/www\.liberal\.gr\/a\?x=1&amp;y=2<\/link>/);
  assert.match(p, /<pubDate>Fri, 11 Dec 2026 10:00:00 GMT<\/pubDate>/);
  assert.doesNotMatch(p, /news\.google/);
});

test("το log έχει μόνο πλήθη: κανένας τίτλος ή σύνδεσμος", async () => {
  const w = world();
  const line = gapLine(await runGap(w.args), w.args.state);
  assert.doesNotMatch(line, /https?:|Άρθρο/);
  assert.match(line, /στάλθηκαν 20/);
});

test("σχέδιο: άγνωστη πηγή ή ημέρα = σφάλμα· το ερώτημα είναι μίας ημέρας· το relay.yml διαβάζεται", () => {
  assert.throws(() => parsePlan("Άλλη|2026-12-11"));
  assert.throws(() => parsePlan("Liberal.gr|χθες"));
  assert.match(decodeURIComponent(dayUrl(parsePlan("Liberal.gr|2026-12-11")[0])), /site:liberal\.gr after:2026-12-11 before:2026-12-12&/);
  const y = readFileSync(new URL("./.github/workflows/relay.yml", import.meta.url), "utf8");
  assert.ok(parsePlan(y.match(/GN_GAP: "([^"]*)"/)[1]).length >= 1);
  assert.equal(Object.keys(GAPS).length, 5);
});

test("relay-fast.yml δεν ξέρει τα χαμένα", () => {
  assert.doesNotMatch(readFileSync(new URL("./.github/workflows/relay-fast.yml", import.meta.url), "utf8"), /GN_GAP/);
});
