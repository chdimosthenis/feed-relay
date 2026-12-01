// Τρέχει χωρίς καμία εξάρτηση:  node --test
// Κανόνας 7155: το πραγματικό fetch είναι μπλοκαρισμένο σε ΟΛΟ το αρχείο (και στο
// κόκκινο τρέξιμο), και στο τέλος ελέγχεται ότι κλήθηκε 0 φορές.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

let realFetchCalls = 0;
const realFetch = globalThis.fetch;
globalThis.fetch = () => {
  realFetchCalls++;
  throw new Error("δίκτυο μπλοκαρισμένο στα τεστ (κανόνας 7155)");
};
after(() => {
  globalThis.fetch = realFetch;
  assert.equal(realFetchCalls, 0, "κανένα πραγματικό αίτημα δικτύου");
});

const { normalizeHost, parseHosts, gnSiteWindowUrl, parseGnItems, summarize, createGnSites, assertGoogle, GN_SITES_MAX } =
  await import("./gn-sites.mjs");
const { HONEST_UA } = await import("./honest-headers.mjs");

const item = (title, iso, src) =>
  `<item><title>${title}</title><pubDate>${new Date(iso).toUTCString()}</pubDate>` +
  `<source url="${src}">X</source></item>`;
const rss = (...i) => `<?xml version="1.0"?><rss><channel>${i.join("")}</channel></rss>`;

function fakeFetch(responder) {
  const calls = [];
  const f = async (url, init) => {
    calls.push({ url, init });
    const { status, body } = responder(url, calls.length);
    return { status, ok: status >= 200 && status < 300, text: async () => body };
  };
  f.calls = calls;
  return f;
}

test("normalizeHost: www, σχήμα, μονοπάτι· απορρίπτει μη τομείς και το Google", () => {
  assert.equal(normalizeHost("https://www.Primesport.gr/"), "primesport.gr");
  assert.equal(normalizeHost("thraki.com.gr"), "thraki.com.gr");
  assert.equal(normalizeHost("basketnews.com/gr/"), "basketnews.com/gr");
  assert.equal(normalizeHost("not a host"), null);
  assert.equal(normalizeHost("localhost"), null);
  assert.equal(normalizeHost("news.google.com"), null);
  assert.equal(normalizeHost(""), null);
});

test("parseHosts: διπλότυπα, απορρίψεις, όριο", () => {
  const r = parseHosts("a.gr, www.a.gr  b.gr,;;bad");
  assert.deepEqual(r.hosts, ["a.gr", "b.gr"]);
  assert.deepEqual(r.rejected, [";;bad"]);
  const many = Array.from({ length: GN_SITES_MAX + 2 }, (_, i) => `s${i}.gr`).join(",");
  const m = parseHosts(many);
  assert.equal(m.hosts.length, GN_SITES_MAX);
  assert.equal(m.dropped.length, 2);
});

test("το ερώτημα: news.google.com, site + when, ελληνική έκδοση", () => {
  const u = new URL(gnSiteWindowUrl("primesport.gr", "2d"));
  assert.equal(u.origin, "https://news.google.com");
  assert.equal(u.searchParams.get("q"), "site:primesport.gr when:2d");
  assert.equal(u.searchParams.get("ceid"), "GR:el");
});

test("parseGnItems/summarize: μετρά μόνο τα στοιχεία του host", () => {
  const xml = rss(
    item("Α - Primesport", "2026-11-29T10:00:00Z", "https://www.primesport.gr"),
    item("Β - Primesport", "2026-11-28T10:00:00Z", "https://primesport.gr"),
    item("Ξένο", "2026-11-29T11:00:00Z", "https://other.gr"),
  );
  const s = summarize("primesport.gr", parseGnItems(xml));
  assert.equal(s.items, 3);
  assert.equal(s.ownItems, 2);
  assert.equal(s.newest, "2026-11-29T10:00:00.000Z");
  assert.equal(s.oldest, "2026-11-28T10:00:00.000Z");
});

test("summarize: «all» = ΟΛΑ τα στοιχεία του host με πλήρη τίτλο και pubDate, ως 100 (χάρτης 7406)", () => {
  const long = "Τ".repeat(180);
  const many = Array.from({ length: 104 }, (_, i) => item(`${long} ${i}`, "2026-11-29T10:00:00Z", "https://a.gr"));
  const s = summarize("a.gr", parseGnItems(rss(item("Ξένο", "2026-11-29T11:00:00Z", "https://other.gr"), ...many)));
  assert.equal(s.ownItems, 104);
  assert.equal(s.all.length, 100);
  assert.deepEqual(s.all[0], { title: `${long} 0`, at: "2026-11-29T10:00:00.000Z" });
  assert.ok(s.all.every((i) => i.title !== "Ξένο"));
  const noDate = summarize("a.gr", [{ title: "Χ", at: null, srcHost: "a.gr" }]);
  assert.deepEqual(noDate.all, [{ title: "Χ", at: null }]);
});

test("run: δύο ερωτήματα ανά host, μόνο Google, έντιμη ταυτότητα, χωρίς ανακατεύθυνση", async () => {
  const f = fakeFetch(() => ({ status: 200, body: rss(item("Α", "2026-11-29T10:00:00Z", "https://a.gr")) }));
  const g = createGnSites({ fetchImpl: f });
  const e = await g.run(["a.gr", "b.gr"]);
  assert.equal(f.calls.length, 4);
  assert.equal(g.requests, 4);
  for (const c of f.calls) {
    assert.equal(new URL(c.url).origin, "https://news.google.com");
    assert.equal(c.init.headers["User-Agent"], HONEST_UA);
    assert.equal(c.init.redirect, "manual");
  }
  assert.equal(e[0]["1d"].ownItems, 1);
  assert.equal(e[1]["2d"].ownItems, 0);
});

test("429/503 του Google: στάση για όλο το run, καμία επανάληψη", async () => {
  const f = fakeFetch((_, n) => ({ status: n === 2 ? 503 : 200, body: rss() }));
  const g = createGnSites({ fetchImpl: f });
  const e = await g.run(["a.gr", "b.gr", "c.gr"]);
  assert.equal(f.calls.length, 2);
  assert.match(g.stopped, /^503 στο a\.gr 2d/);
  assert.ok(e[1]["1d"].skipped);
  assert.ok(e[2]["2d"].skipped);
});

test("σφάλμα δικτύου: καταγράφεται, συνεχίζει, χωρίς επανάληψη", async () => {
  const f = fakeFetch((_, n) => {
    if (n === 1) throw new Error("ECONNRESET");
    return { status: 200, body: rss() };
  });
  const g = createGnSites({ fetchImpl: f });
  const e = await g.run(["a.gr"]);
  assert.equal(f.calls.length, 2);
  assert.match(e[0]["1d"].error, /ECONNRESET/);
  assert.equal(e[0]["2d"].ownItems, 0);
});

test("φρουρός: κανένα αίτημα εκτός news.google.com", () => {
  assert.doesNotThrow(() => assertGoogle(gnSiteWindowUrl("a.gr", "1d")));
  assert.throws(() => assertGoogle("https://primesport.gr/feed/"), /εκτός Google/);
  assert.throws(() => assertGoogle("http://news.google.com/rss"), /εκτός Google/);
  assert.throws(() => assertGoogle("https://news.google.com.evil.gr/rss"), /εκτός Google/);
});

test("workflow gn-sites.yml: μόνο dispatch, χωρίς μυστικά, ένα βήμα node", () => {
  const y = readFileSync(new URL("./.github/workflows/gn-sites.yml", import.meta.url), "utf8");
  assert.match(y, /workflow_dispatch:/);
  assert.doesNotMatch(y, /schedule:/);
  assert.doesNotMatch(y, /secrets\./);
  assert.match(y, /node gn-sites\.mjs/);
  assert.match(y, /contents: read/);
});
