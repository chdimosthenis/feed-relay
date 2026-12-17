// Χάρτης 8245: η ουρά των πηγών άρνησης φεύγει ως G, σε δόσεις, χωρίς κανένα αίτημα στο Google.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gBacklog, gBacklogLine, spareDropped } from "./gn-spare.mjs";
import { finalizePrimary, gSeenTwin, memoKey, newRunContext } from "./link-memo.mjs";

const L = (s) => `https://news.google.com/rss/articles/${s}?oc=5`;
const T0 = Date.parse("2026-12-15T12:00:00Z");
const rec = (o) => ({
  v: 1, pending: {},
  dropped: Object.fromEntries(Object.entries(o).map(([s, ids]) => [s, Object.fromEntries(ids.map(([id, min, title]) =>
    [memoKey(L(id)), { title: title ?? `Άρθρο ${id} - x.gr`, link: L(id), pub: T0 + min * 60000, since: T0, at: T0 }]))])),
});
const G = new Set(["Liberal.gr", "Reader"]);
function poster(failFor = null) {
  const posts = [];
  return { posts, post: async (s, p) => { if (s === failFor) throw new Error("x"); posts.push([s, (p.match(/<item>/g) ?? []).length, p]); } };
}

test("στέλνει ως G μόνο πηγές gRow, με τίτλο, παλαιότερα πρώτα κυκλικά, ως perRun· καμία ανάλυση", async () => {
  const record = rec({ "Liberal.gr": [["l1", 1], ["l2", 2], ["l3", 3, "- liberal.gr"]], Reader: [["r1", 5]], Taxheaven: [["t1", 9]] });
  const p = poster();
  const r = await gBacklog({ record, gRowSources: G, post: p.post, perRun: 2, maxTotal: 200, nowMs: 7 });
  assert.equal(r.sent, 2);
  assert.deepEqual(p.posts.map(([s, n]) => [s, n]).sort(), [["Liberal.gr", 1], ["Reader", 1]]);
  assert.ok(p.posts.find(([s]) => s === "Liberal.gr")[2].includes(`<link>${L("l1").replace(/&/g, "&amp;")}</link>`), "url = ο σύνδεσμος Google, το παλαιότερο πρώτο");
  assert.ok(!p.posts.some(([, , x]) => x.includes("<gn>")), "χωρίς <gn>");
  assert.equal(record.dropped["Liberal.gr"][memoKey(L("l1"))].g, 7, "μένει στην ουρά με σημάδι g");
  assert.equal(record.dropped.Taxheaven[memoKey(L("t1"))].g, undefined, "πηγή χωρίς gRow: τίποτα");
  assert.equal(record.gBacklogSent, 2);
  assert.equal(r.waiting, 1, "l2· το l3 χωρίς τίτλο δεν μετρά");
});

test("δόσεις: maxTotal σταματά συνολικά, ακόμη και με μεγάλο perRun· τα ήδη G δεν ξαναστέλνονται", async () => {
  const record = rec({ "Liberal.gr": [["a", 1], ["b", 2], ["c", 3]] });
  const p = poster();
  assert.equal((await gBacklog({ record, gRowSources: G, post: p.post, perRun: 100, maxTotal: 2, nowMs: 1 })).sent, 2);
  const r2 = await gBacklog({ record, gRowSources: G, post: p.post, perRun: 100, maxTotal: 2, nowMs: 2 });
  assert.equal(r2.sent, 0);
  const r3 = await gBacklog({ record, gRowSources: G, post: p.post, perRun: 100, maxTotal: 10, nowMs: 3 });
  assert.equal(r3.sent, 1);
  assert.equal(record.gBacklogSent, 3);
  assert.match(gBacklogLine(r3), /στάλθηκαν 1 · σύνολο 3 · περιμένουν 0/);
});

test("αποτυχημένη αποστολή: χωρίς σημάδι g, ξαναδοκιμάζεται, δεν μετρά στο σύνολο", async () => {
  const record = rec({ "Liberal.gr": [["a", 1]], Reader: [["b", 1]] });
  const p = poster("Reader");
  const r = await gBacklog({ record, gRowSources: G, post: p.post, perRun: 10, maxTotal: 10, nowMs: 5 });
  assert.equal(r.sent, 1);
  assert.equal(r.failed, 1);
  assert.equal(record.dropped.Reader[memoKey(L("b"))].g, undefined);
  assert.equal(record.gBacklogSent, 1);
});

test("κλειστό: perRun 0 ή maxTotal 0 ⇒ καμία αποστολή", async () => {
  const p = poster();
  assert.equal((await gBacklog({ record: rec({ "Liberal.gr": [["a", 1]] }), gRowSources: G, post: p.post, perRun: 0, maxTotal: 9, nowMs: 1 })).sent, 0);
  assert.equal((await gBacklog({ record: rec({ "Liberal.gr": [["a", 1]] }), gRowSources: G, post: p.post, perRun: 9, maxTotal: 0, nowMs: 1 })).sent, 0);
  assert.equal(p.posts.length, 0);
});

test("ό,τι έφυγε ως G και αναλύεται αργότερα από το περίσσευμα φεύγει με <gn>", async () => {
  const record = rec({ "Liberal.gr": [["a", 1], ["b", 2]] });
  record.dropped["Liberal.gr"][memoKey(L("a"))].g = 1;
  const posts = [];
  await spareDropped({
    record, memo: { v: 2, t: {} }, ctx: newRunContext(200), today: 1, perRun: 10,
    resolve: async (l) => `https://liberal.gr/${l.match(/articles\/([^?]+)/)[1]}`,
    post: async (s, p) => void posts.push(p),
  });
  const xml = posts.join("");
  assert.ok(xml.includes(`<link>https://liberal.gr/a</link><pubDate>`) && xml.includes(`<gn>${L("a")}</gn>`));
  assert.ok(!/<link>https:\/\/liberal\.gr\/b<\/link><pubDate>[^<]*<\/pubDate><gn>/.test(xml), "το b δεν είχε φύγει ως G");
});

test("relay.mjs: η ουρά G τρέχει ΚΑΙ μετά από 429 (έξω από το μπλοκ του περισσεύματος), με GN_G_ROWS και GN_G_BACKLOG", () => {
  const src = readFileSync(new URL("./relay.mjs", import.meta.url), "utf8");
  const spare = src.indexOf("if (!FAST && !googleBroke) {");
  const back = src.indexOf("if (!FAST && G_ROWS && G_BACKLOG > 0) {");
  const save = src.indexOf("saveDropped(GN_DROPPED_FILE");
  assert.ok(spare > 0 && back > spare && back < save, "μετά το περίσσευμα, πριν γραφτεί η ουρά");
  assert.match(src, /const G_BACKLOG = Number\(process\.env\.GN_G_BACKLOG\) \|\| 0;/);
  assert.match(src, /maxTotal: process\.env\.GN_G_BACKLOG_MAX \? Number\(process\.env\.GN_G_BACKLOG_MAX\) : Infinity/);
  assert.match(src, /ctx: gn,/);
  const yml = readFileSync(new URL("./.github/workflows/relay.yml", import.meta.url), "utf8");
  assert.match(yml, /GN_G_BACKLOG: "400"/);
  assert.doesNotMatch(yml, /GN_G_BACKLOG_MAX/, "8254: μόνιμη, χωρίς συνολικό όριο");
});

test("8247: σειρά = η σειρά που πετά το όριο των 200 (παλαιότερο `at` πρώτο, μετά `pub`), κυκλικά ανά πηγή", async () => {
  const record = rec({ "Liberal.gr": [["new", 50], ["old", 10], ["mid", 30]], Reader: [["r2", 40], ["r1", 5]] });
  record.dropped["Liberal.gr"][memoKey(L("new"))].at = T0 - 3 * 86400000;
  record.dropped["Liberal.gr"][memoKey(L("old"))].at = T0 - 1 * 86400000;
  const p = poster();
  await gBacklog({ record, gRowSources: G, post: p.post, perRun: 3, maxTotal: 99, nowMs: 1 });
  const sentKeys = Object.entries(record.dropped).flatMap(([s, e]) => Object.values(e).filter((d) => d.g).map((d) => `${s}:${d.link.match(/articles\/([^?]+)/)[1]}`));
  assert.deepEqual(sentKeys.sort(), ["Liberal.gr:new", "Liberal.gr:old", "Reader:r1"].sort(), "Liberal: πρώτα το παλαιότερο at (new), μετά old· Reader: πρώτα r1");
});

// Χάρτης 8254: τα τρία πραγματικά διπλά G+G της 17/12 (δύο Google ID, ίδιο run, παράλληλα POST στον fetcher).
const AGR = "Στην πανελλαδική κινητοποίηση της ΚΕΔΕ στην Αθήνα ο Δήμαρχος Αμφιλοχίας";
const IM1 = "Αλλαγή πορείας για το τάνκερ του Θανάση Μαρτίνου: Στη Βραζιλία ξεφορτώνει το ρωσικό ντίζελ";
const IM2 = "Revolut: «Χρυσώνουν» το διάβασμα οι Έλληνες γονείς - Στα 477 ευρώ το ετήσιο χαρτζιλίκι - Η Ημερησία";
const G2 = new Set(["AgrinioPress", "Imerisia"]);

test("8254: AgrinioPress και Imerisia — ένα G ανά πηγή + τίτλο ±12h, ακόμη κι αν πέφτουν σε άλλο φορτίο των 25", async () => {
  // 30 στοιχεία της Imerisia ⇒ δύο φορτία· οι δίδυμοι στις θέσεις 0/26 και 1/27.
  const im = Array.from({ length: 30 }, (_, i) => [`im${i}`, i, `Άρθρο ${i} - Ημερησία`]);
  im[26] = ["im26", 0, `${IM1} - Ημερησία`];
  im[0] = ["im0", 0, `${IM1} - Ημερησία`];
  im[1] = ["im1", 1, `${IM2} - Ημερησία`];
  im[27] = ["im27", 1, `${IM2} - Ημερησία`];
  const record = rec({ AgrinioPress: [["a1", 0, `${AGR} - AgrinioPress`], ["a2", -4, `${AGR}  - AgrinioPress`]], Imerisia: im });
  const p = poster();
  const r = await gBacklog({ record, gRowSources: G2, post: p.post, perRun: 400, nowMs: 9, ctx: {} });
  const sentTitles = p.posts.flatMap(([, , x]) => [...x.matchAll(/<title>([^<]*)<\/title>/g)].map((m) => m[1]));
  for (const t of [AGR, IM1, IM2]) assert.equal(sentTitles.filter((x) => x.startsWith(t)).length, 1, t);
  assert.equal(r.twins, 3);
  assert.equal(r.sent, 2 + 30 - 3);
  const marked = Object.values(record.dropped).flatMap((e) => Object.values(e)).filter((d) => d.g === 9).length;
  assert.equal(marked, 32, "και οι δίδυμοι μαρκάρονται g, για να μη ξαναδιαλεχτούν");
  const again = await gBacklog({ record, gRowSources: G2, post: p.post, perRun: 400, nowMs: 10, ctx: {} });
  assert.equal(again.sent + again.twins, 0);
});

test("8254: ίδιος τίτλος αλλά 13 ώρες μακριά ⇒ δύο άρθρα, φεύγουν και τα δύο", async () => {
  const record = rec({ Imerisia: [["x1", 0, `${IM1} - Ημερησία`], ["x2", 13 * 60, `${IM1} - Ημερησία`]] });
  const r = await gBacklog({ record, gRowSources: G2, post: poster().post, perRun: 9, nowMs: 1, ctx: {} });
  assert.equal(r.sent, 2);
  assert.equal(r.twins, 0);
});

test("8254: ζωντανή G του ίδιου run ⇒ ο δίδυμος της ουράς ΔΕΝ φεύγει (κοινό ctx.gSeen)", async () => {
  const ctx = {};
  const plan = {
    source: "Imerisia", gRows: true, entries: {}, stored: new Set(), got: new Map(), checkFailed: false,
    fresh: [{ link: L("live"), key: memoKey(L("live")), title: `${IM1} - Ημερησία`, at: T0 + 30 * 60000 }],
    gone: [], upgrade: [], queue: [], attempted: 0, failures: 0, refusedHere: 0, xml: "<rss><channel></channel></rss>",
  };
  finalizePrimary(plan, ctx, 1);
  const record = rec({ Imerisia: [["q", 0, `${IM1} - Ημερησία`], ["other", 1, "Άλλο θέμα - Ημερησία"]] });
  const r = await gBacklog({ record, gRowSources: G2, post: poster().post, perRun: 9, nowMs: 1, ctx });
  assert.equal(r.twins, 1);
  assert.equal(r.sent, 1);
});

test("8256: κλειδί = ολόκληρος ο τίτλος (κενά ενοποιημένα), χωρίς αποκοπή· όχι μεταξύ πηγών", () => {
  const ctx = {};
  assert.equal(gSeenTwin(ctx, "A", `${AGR} - AgrinioPress`, 0), null);
  assert.ok(gSeenTwin(ctx, "A", `${AGR.replace(/ /g, "  ")}  - AgrinioPress`, 3600_000));
  assert.equal(gSeenTwin(ctx, "B", `${AGR} - AgrinioPress`, 0), null);
});

test("8256: «Παναθηναϊκός - Ολυμπιακός» και «Παναθηναϊκός - ΑΕΚ» ΔΕΝ είναι δίδυμοι, με ή χωρίς ετικέτα εκδότη", async () => {
  for (const suffix of ["", " - Primesport"]) {
    const record = rec({ Primesport: [
      ["p1", 0, `Παναθηναϊκός - Ολυμπιακός: Η ώρα και το κανάλι${suffix}`],
      ["p2", 5, `Παναθηναϊκός - ΑΕΚ: Η ώρα και το κανάλι${suffix}`],
    ] });
    const r = await gBacklog({ record, gRowSources: new Set(["Primesport"]), post: poster().post, perRun: 9, nowMs: 1, ctx: {} });
    assert.equal(r.sent, 2, suffix || "χωρίς ετικέτα");
    assert.equal(r.twins, 0);
  }
});

test("8256: ο δίδυμος μαρκάρεται ΜΟΝΟ αν ο αδελφός του στάλθηκε· αλλιώς μένει για το επόμενο run", async () => {
  const record = rec({ Imerisia: [["s1", 0, `${IM1} - Ημερησία`], ["s2", 1, `${IM1} - Ημερησία`]] });
  const fail = poster("Imerisia");
  const r = await gBacklog({ record, gRowSources: G2, post: fail.post, perRun: 9, nowMs: 3, ctx: {} });
  assert.equal(r.sent, 0);
  assert.equal(r.failed, 1);
  assert.equal(r.twins, 0);
  for (const d of Object.values(record.dropped.Imerisia)) assert.equal(d.g, undefined, "κανένα σημάδι");
  const ok = await gBacklog({ record, gRowSources: G2, post: poster().post, perRun: 9, nowMs: 4, ctx: {} });
  assert.equal(ok.sent, 1);
  assert.equal(ok.twins, 1);
  for (const d of Object.values(record.dropped.Imerisia)) assert.equal(d.g, 4);
});
