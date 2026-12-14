/**
 * ΟΙ ΕΦΕΔΡΙΚΕΣ ΤΩΝ ΕΚΔΟΤΩΝ ΕΙΝΑΙ ΣΤΟΧΟΙ GOOGLE (χάρτης 8063, 8068, 8070, 14/12/2026).
 * Στις 10:01Z, με στάση από τις 10:01:33Z, η BusinessNews έκανε άλλες 30 απόπειρες και η
 * KavalaNews 14, και έλυναν κάθε φορά τα ίδια άρθρα. Εδώ τρέχει ΟΛΟΚΛΗΡΟ το relay.mjs, με
 * ψεύτικο δίκτυο: κανένα αίτημα δεν βγαίνει.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { memoKey } from "./link-memo.mjs";

const NOW = Date.now();
const gn = (id) => `https://news.google.com/rss/articles/${id}?oc=5`;
const pub = (i) => `https://www.businessnews.gr/article/${i}/titlos`;
const FEED = `<rss><channel>${Array.from({ length: 30 }, (_, i) => `<item><title>Ένας μεγάλος τίτλος ${i}</title><link>${gn(`I${i}`)}</link><pubDate>${new Date(NOW - i * 60_000).toUTCString()}</pubDate></item>`).join("")}</channel></rss>`;
const OWN = `<rss><channel><item><title>Δικό του</title><link>https://ekdotis.gr/1</link><pubDate>${new Date(NOW).toUTCString()}</pubDate></item></channel></rss>`;

/** `refuse` = ποιοι εκδότες δίνουν 403 (regex στο url). `search` = πηγαίος κώδικας u → Response. */
function run({ refuse, search, only = "", memo = null, own = OWN }) {
  const dir = mkdtempSync(join(tmpdir(), "fallback-stop-"));
  try {
    const log = join(dir, "calls.json");
    const stub = join(dir, "stub.mjs");
    if (memo) writeFileSync(join(dir, "gn-links.json"), JSON.stringify(memo));
    writeFileSync(
      stub,
      `import { writeFileSync } from "node:fs";
const calls = []; const FEED = ${JSON.stringify(FEED)}; const OWN = ${JSON.stringify(own)};
const no = (s) => new Response("", { status: s });
const search = ${search};
process.on("exit", () => writeFileSync(${JSON.stringify(log)}, JSON.stringify(calls)));
globalThis.fetch = async (u, o) => {
  u = String(u);
  const kind = u.startsWith("http://worker.test") ? new URL(u).pathname : u.includes("news.google.com/rss/search") ? "search" : u.includes("news.google.com") ? "resolve" : "publisher";
  calls.push({ kind, url: decodeURIComponent(u), body: kind.startsWith("/") ? JSON.parse(o.body) : null });
  await new Promise((r) => setImmediate(r));
  if (kind === "/relay-refusal") return Response.json({ then: "aggregator", reason: "τεστ" });
  if (kind === "/known-urls") return Response.json({ known: [] });
  if (kind.startsWith("/")) return new Response("ok");
  if (kind === "publisher") return ${refuse}.test(u) ? no(403) : new Response(OWN);
  if (kind === "search") return search(u);
  return no(404);
};`,
    );
    const r = spawnSync(process.execPath, ["--import", pathToFileURL(stub).href, fileURLToPath(new URL("./relay.mjs", import.meta.url))], {
      cwd: dir,
      encoding: "utf8",
      timeout: 60_000,
      env: { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, FETCHER_URL: "http://worker.test", FETCHER_SECRET: "x", RELAY_ONLY: only, GN_WAVE_PAUSE_MS: "0" },
    });
    let dropped = null;
    let memory = null;
    try {
      memory = JSON.parse(readFileSync(join(dir, "gn-links.json"), "utf8"));
      dropped = JSON.parse(readFileSync(join(dir, "gn-dropped.json"), "utf8"));
    } catch {
      // η γρήγορη λωρίδα δεν το γράφει
    }
    return { out: r.stdout + r.stderr, calls: JSON.parse(readFileSync(log, "utf8")), dropped, memory, status: r.status };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
const of = (r, kind) => r.calls.filter((c) => c.kind === kind);
const posts = (r, source) => of(r, "/ingest-external").filter((c) => c.body.source === source).map((c) => c.body);
const BN = "/businessnews\\.gr/";

test("BusinessNews: τα γνωστά φεύγουν χωρίς καμία ανάλυση, ΚΑΙ με στάση, ως εφεδρική με τη δική της άρνηση", () => {
  const memo = { v: 2, t: { BusinessNews: Object.fromEntries(Array.from({ length: 10 }, (_, i) => [memoKey(gn(`I${i}`)), [pub(i), Math.floor(NOW / 86_400_000)]])) } };
  const r = run({ refuse: BN, memo, search: `(u) => ${BN}.test(decodeURIComponent(u)) ? new Response(FEED) : no(429)` });
  assert.match(r.out, /στάση 429\/503: ΝΑΙ/);
  assert.equal(of(r, "resolve").length, 0, r.out);
  const [p, ...more] = posts(r, "BusinessNews");
  assert.equal(more.length, 0);
  assert.deepEqual([p.viaFallback, p.refusalStatus, p.kind], [true, 403, "rss"]);
  assert.equal((p.payload.match(/<item>/g) ?? []).length, 10);
  assert.ok(!p.payload.includes("news.google.com"));
  // Τα 15 του παραθύρου που περιμένουν καταγράφονται, όπως των κύριων.
  assert.equal(Object.keys(r.dropped.pending.BusinessNews).length, 15);
});

test("πρώτα οι εκδότες: καμία ερώτηση στη Google πριν τελειώσουν, και οι εφεδρικές πρώτες στο κύμα 1", () => {
  const r = run({ refuse: BN, search: "() => no(429)" });
  const firstSearch = r.calls.findIndex((c) => c.kind === "search");
  const lastPublisher = r.calls.findLastIndex((c) => c.kind === "publisher");
  assert.ok(lastPublisher > 0 && firstSearch > lastPublisher);
  assert.match(r.calls[firstSearch].url, /businessnews\.gr/);
  assert.ok(of(r, "/ingest-external").length > 50);
});

test("όλα κλειστά: μετά τη στάση καμία εφεδρική δεν ρωτά, τίποτα άδειο δεν στέλνεται, όλες με όνομα στο log", () => {
  const r = run({ refuse: "/./", search: "() => no(429)" });
  // Οι εφεδρικές είναι πρώτες στο κύμα 1 και φεύγουν έξι έξι: μόνο όσες ήταν ήδη στον αέρα.
  const fallback = of(r, "search").filter((c) => !c.url.includes("when:7d") && /businessnews|kavalanews|efsyn|enikos|zougla|newmoney/.test(c.url));
  assert.ok(fallback.length <= 6, `${fallback.length}`);
  assert.equal(of(r, "/ingest-external").length, 0);
  assert.equal(of(r, "/relay-refusal").find((c) => c.body.source === "BusinessNews").body.refusalStatus, 403);
  const named = /έμειναν χωρίς τίποτα (\d+)/.exec(r.out)[1];
  assert.equal(named, /εφεδρικές: (\d+) εκδότες/.exec(r.out)[1]);
  assert.match(r.out, /✗ BusinessNews \(rss\): publisher HTTP 403 → /);
});

test("κανένα λυμένο: δεν στέλνεται άδειο φορτίο (θα μηδένιζε τη σειρά αποτυχιών)", () => {
  const r = run({ refuse: BN, search: `(u) => ${BN}.test(decodeURIComponent(u)) ? new Response(FEED) : new Response("<rss><channel></channel></rss>")` });
  assert.equal(posts(r, "BusinessNews").length, 0);
  assert.ok(of(r, "resolve").length > 0);
  assert.match(r.out, /✗ BusinessNews \(rss\): publisher HTTP 403 → εφεδρική: κανένα λυμένο ακόμη, 30 σε αναμονή/);
});

test("πηγή με δική της ροή ΚΑΙ στόχο Google (Stockwatch): η άρνηση ρωτά τη Google μία φορά, όχι δύο", () => {
  const r = run({ refuse: "/stockwatch/", search: `(u) => new Response("<rss><channel></channel></rss>")` });
  assert.equal(of(r, "search").filter((c) => c.url.includes("stockwatch")).length, 1);
  const p = posts(r, "Stockwatch");
  assert.equal(p.length, 1);
  assert.equal(p[0].viaFallback, true);
});

test("γρήγορη λωρίδα: ποτέ Google, η πηγή περιμένει το πλήρες run", () => {
  const r = run({ refuse: BN, only: "BusinessNews,Pelop", search: "() => new Response(FEED)" });
  assert.equal(of(r, "search").length + of(r, "resolve").length, 0);
  assert.equal(posts(r, "Pelop").length, 1);
  assert.match(r.out, /✗ BusinessNews .*εφεδρική μόνο στο πλήρες run/);
});

test("μετρητής 8069: 7 ημέρες → 1 ημέρα, πόσες φορές και πόσες απάντησαν· ο μετρητής δεν τυπώνει συνδέσμους", () => {
  const r = run({ refuse: "/$^/", search: `(u) => decodeURIComponent(u).includes("when:7d") ? no(429) : new Response("<rss><channel></channel></rss>")` });
  const m = /7 ημέρες → 1 ημέρα (\d+) \(απάντησαν (\d+)\) · 503 → 3 s 0 \(απάντησαν 0\)/.exec(r.out);
  assert.ok(Number(m[1]) > 20 && m[1] === m[2], m[0]);
  assert.doesNotMatch(r.out, /rss\/articles/);
});

test("relay.mjs: φάση Google σε try μετά τους εκδότες, και το περίσσευμα με viaFallback όταν ο εκδότης αρνήθηκε", () => {
  const s = readFileSync(new URL("./relay.mjs", import.meta.url), "utf8").replace(/\r\n/g, "\n");
  assert.ok(s.indexOf("queue.length) }, worker)") < s.indexOf("await runWaves("));
  assert.match(s, /try \{\n  const waves = await runWaves\(/);
  assert.match(s, /if \(!FAST && !googleBroke\) \{\n  const spareCap/);
  assert.match(s, /viaFallback: Boolean\(r\), refusalStatus: r\?\.status/);
});

test("BusinessNews (χάρτης 8087): ό,τι έστειλε η δική της ροή δεν ξαναλύνεται στην επόμενη εφεδρική, και φεύγει από την ουρά", () => {
  // Run 1: ο εκδότης απαντά με τα ίδια 30 άρθρα, με δικές του διευθύνσεις.
  const own = FEED.replace(/https:\/\/news\.google\.com\/rss\/articles\/I(\d+)\?oc=5/g, "https://www.businessnews.gr/article/$1/titlos");
  const one = run({ refuse: "/$^/", search: "() => no(429)", own });
  assert.equal(Object.keys(one.memory.own.BusinessNews).length, 25);
  // Run 2: αρνείται. Η Google δίνει τα ίδια 30: τα 25 τα έχουμε, ρωτιούνται μόνο τα άλλα 5.
  const google = FEED.replace(/<\/title>/g, " - BusinessNews.gr</title>");
  const two = run({ refuse: BN, memo: one.memory, search: `(u) => ${BN}.test(decodeURIComponent(u)) ? new Response(${JSON.stringify(google)}) : new Response("<rss><channel></channel></rss>")` });
  assert.equal(of(two, "resolve").length, 5, two.out);
  assert.match(two.out, /τα έχουμε από τη ροή του εκδότη: 25 στις ροές, 0 στην ουρά/);
  assert.doesNotMatch(two.out, /Ένας μεγάλος τίτλος/);
});
