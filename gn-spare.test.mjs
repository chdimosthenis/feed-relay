import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { roundRobin, spareDropped, spareLine, spareLive } from "./gn-spare.mjs";
import { finalizePrimary, isLateTitle, memoKey, newRunContext, planPrimary, resolveFair } from "./link-memo.mjs";
import { parsePlan, runGap } from "./gn-gap.mjs";

const L = (s) => `https://news.google.com/rss/articles/${s}?oc=5`;
const T0 = Date.parse("2026-12-13T12:00:00Z");
const refused = () => Object.assign(new Error("Google HTTP 503"), { refused: true });
const rec = (o) => ({
  v: 1, pending: {},
  dropped: Object.fromEntries(Object.entries(o).map(([s, ids]) => [s, Object.fromEntries(ids.map(([id, min, title]) =>
    [memoKey(L(id)), { title: title ?? `Άρθρο ${id} - x.gr`, link: L(id), pub: T0 + min * 60000, since: T0, at: T0 }]))])),
});
function env(over = {}) {
  const w = { asked: [], posts: [] };
  w.args = {
    memo: { v: 2, t: {} }, ctx: newRunContext(200), today: 1, perRun: 100,
    resolve: async (l) => (w.asked.push(l), `https://x.gr/${l.match(/articles\/([^?]+)/)[1]}`),
    post: async (s, p) => void w.posts.push([s, (p.match(/<item>/g) ?? []).length, p]),
    ...over,
  };
  return w;
}

test("όσα βγήκαν: νεότερα πρώτα, κυκλικά ανά πηγή, άδειοι τίτλοι στο τέλος", async () => {
  const w = env({ record: rec({ A: [["a1", 1], ["a2", 2], ["a3", 3, "- gavros.gr"]], B: [["b1", 1], ["b2", 5]] }) });
  const r = await spareDropped(w.args);
  assert.deepEqual(w.asked, ["a2", "b2", "a1", "b1", "a3"].map(L));
  assert.deepEqual([r.calls, r.sent, r.left], [5, 5, 0]);
  assert.equal(w.args.memo.t.A[memoKey(L("a2"))][0], "https://x.gr/a2");
  assert.match(w.posts[0][2], /<pubDate>Sun, 13 Dec 2026 12:02:00 GMT<\/pubDate>/);
  assert.equal(w.args.ctx.budget, 195);
});

test("όριο ανά run και κοινό ταβάνι: ό,τι δεν χώρεσε μένει στο αρχείο", async () => {
  const ids = Array.from({ length: 60 }, (_, i) => [`n${i}`, i]);
  const w = env({ record: rec({ A: ids }), perRun: 40 });
  const r = await spareDropped(w.args);
  assert.deepEqual([r.calls, r.sent, r.left], [40, 40, 20]);
  assert.deepEqual(w.posts.map((p) => p[1]), [25, 15]);
  const v = env({ record: rec({ A: ids }), ctx: { ...newRunContext(200), budget: 7 } });
  assert.equal((await spareDropped(v.args)).calls, 7);
});

test("άρνηση, ζωντανά σε αναμονή ή μηδενικό όριο ⇒ κανένα αίτημα", async () => {
  for (const o of [{ ctx: { ...newRunContext(200), refused: true } }, { ctx: { ...newRunContext(200), keptCap: 1 } }, { perRun: 0 }]) {
    const w = env({ record: rec({ A: [["a", 1]] }), ...o });
    const r = await spareDropped(w.args);
    assert.deepEqual([r.ran, w.asked.length, w.posts.length, r.left], [false, 0, 0, 1]);
  }
});

test("άρνηση στη μέση: στάση, ό,τι λύθηκε στέλνεται", async () => {
  let n = 0;
  const w = env({ record: rec({ A: [["a", 1], ["b", 2], ["c", 3]] }), resolve: async () => { if (++n === 2) throw refused(); return "https://x.gr/1"; } });
  const r = await spareDropped(w.args);
  assert.deepEqual([n, r.refused, r.sent, r.left], [2, true, 1, 2]);
});

test("αποτυχία αποστολής: ξαναστέλνεται χωρίς δεύτερη ανάλυση· τρεις αστοχίες ανάλυσης ⇒ τέλος", async () => {
  const record = rec({ A: [["a", 1]] });
  const w = env({ record, post: async () => { throw new Error("502"); } });
  await spareDropped(w.args);
  assert.equal(record.dropped.A[memoKey(L("a"))].u, "https://x.gr/a");
  const v = env({ record, memo: w.args.memo });
  assert.deepEqual([(await spareDropped(v.args)).sent, v.asked.length], [1, 0]);

  const bad = rec({ A: [["z", 1]] });
  let n = 0;
  for (let i = 0; i < 5; i++) await spareDropped(env({ record: bad, resolve: async () => (n++, null) }).args);
  assert.equal(n, 3);
});

test("ό,τι ανέλυσε εν τω μεταξύ η ζωντανή λωρίδα φεύγει από το αρχείο χωρίς αίτημα", async () => {
  const w = env({ record: rec({ A: [["a", 1]] }), memo: { v: 2, t: { A: { [memoKey(L("a"))]: ["https://x.gr/a", 1] } } } });
  const r = await spareDropped(w.args);
  assert.deepEqual([w.asked.length, w.posts.length, r.left], [0, 0, 0]);
});

const feed = (ids) => `<rss>${ids.map((i, k) => `<item><title>Τίτλος ${i} - x.gr</title><link>${L(i)}</link><pubDate>${new Date(T0 - k * 60000).toUTCString()}</pubDate></item>`).join("")}</rss>`;

test("ΤΟ ΠΕΡΙΣΤΑΤΙΚΟ ΤΩΝ 21:34Z: το μερίδιο του κύματος τελείωσε, το περίσσευμα πάει ΠΡΩΤΑ στα ζωντανά", async () => {
  const w = env();
  const { ctx, memo } = w.args;
  const plan = await planPrimary({ source: "A", xml: feed(["1", "2", "3", "4", "5"]), memo, today: 1, known: async () => new Set() });
  ctx.budget = 2;
  await resolveFair([plan], ctx, async (l) => `https://x.gr/${l.length}`, 1);
  ctx.budget = 100;
  finalizePrimary(plan, ctx, 1);
  assert.deepEqual([plan.queue.length, ctx.keptCap, ctx.resolved], [3, 3, 2]);
  const r = await spareLive({ ...w.args, plans: [plan] });
  assert.deepEqual([r.waiting, r.calls, r.sent, ctx.keptCap, ctx.resolved, ctx.budget], [3, 3, 3, 0, 5, 97]);
  assert.deepEqual(w.asked, [L("3"), L("4"), L("5")]);
  assert.equal(memo.t.A[memoKey(L("5"))][0], "https://x.gr/5");
  assert.match(w.posts[0][2], /Τίτλος 3/);
});

test("ζωντανά: μετά από άρνηση στο run τίποτα· όσα δεν χώρεσαν κρατούν κλειστά τα επόμενα", async () => {
  const w = env({ ctx: { ...newRunContext(200), refused: true } });
  const plan = { source: "A", entries: {}, queue: [{ link: L("1"), key: "k", title: "Ένα", at: T0 }] };
  assert.equal((await spareLive({ ...w.args, plans: [plan] })).refused, true);
  assert.equal(w.asked.length, 0);
  const v = env({ ctx: { ...newRunContext(200), budget: 0, keptCap: 1 }, record: rec({ A: [["a", 1]] }) });
  await spareLive({ ...v.args, plans: [plan] });
  assert.equal((await spareDropped(v.args)).ran, false);
});

test("κοινό όριο: τα παλιά χαμένα παίρνουν ό,τι άφησαν όσα βγήκαν", async () => {
  const w = env({ record: rec({ A: Array.from({ length: 70 }, (_, i) => [`n${i}`, i]) }) });
  const d = await spareDropped(w.args);
  const items = Array.from({ length: 60 }, (_, i) => `<item><title>Παλιό άρθρο ${i} - Liberal.gr</title><link>${L(`g${i}`)}</link><pubDate>Fri, 11 Dec 2026 10:00:00 GMT</pubDate><source url="https://www.liberal.gr">L</source></item>`).join("");
  let n = 0;
  const g = await runGap({
    ...w.args, state: { v: 1, asked: {}, queue: [], titles: {}, sent: 20 }, plan: parsePlan("Liberal.gr|2026-12-11"),
    perRun: 100 - d.calls, maxTotal: 5000, ask: async () => `<rss>${items}</rss>`, resolve: async () => `https://www.liberal.gr/politiki/${n++}`,
  });
  assert.deepEqual([d.calls, g.calls, w.args.ctx.budget], [70, 30, 100]);
});

test("log μόνο πλήθη· άδειος τίτλος στο τέλος για κάθε πηγή· σειρά και ρυθμίσεις στο relay", () => {
  assert.doesNotMatch(spareLine({ waiting: 1, calls: 1, sent: 1, refused: false }, { ran: true, calls: 2, sent: 2, left: 0, refused: false }), /https?:/);
  assert.equal(isLateTitle("Gavros", "- gavros.gr"), true);
  assert.equal(isLateTitle("Gavros", "Ολυμπιακός - gavros.gr"), false);
  assert.equal(isLateTitle("Gavros", "ΓΚΟΛ - gavros.gr"), false);
  assert.deepEqual(roundRobin([[1, 2], [3]].map((l) => l.map((n) => ({ n })))).map((x) => x.n), [1, 3, 2]);
  const src = readFileSync(new URL("./relay.mjs", import.meta.url), "utf8");
  const at = ["await runWaves(", "await spareLive(", "await spareDropped(", "await runGap(", "saveDropped(GN_DROPPED_FILE", "saveMemo(GN_LINKS_FILE"].map((s) => src.indexOf(s));
  assert.ok(at.every((x) => x > 0));
  assert.deepEqual([...at].sort((a, b) => a - b), at);
  const y = readFileSync(new URL("./.github/workflows/relay.yml", import.meta.url), "utf8");
  assert.match(y, /GN_PRIMARY_RESOLVE_CAP: "200"/);
  assert.match(y, /GN_SPARE_PER_RUN: "100"/);
  // Χάρτης 7984: τα παλιά χαμένα κλειδωμένα στη δοκιμή ώσπου να μαρτυρηθούν τα 20.
  assert.deepEqual(parsePlan(y.match(/GN_GAP: "([^"]*)"/)[1]).map((x) => x.key), ["Liberal.gr|2026-12-11"]);
  assert.match(y, /GN_GAP_MAX_TOTAL: "99"/);
});
