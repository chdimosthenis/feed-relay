// Τρέχει χωρίς καμία εξάρτηση:  node --test
// Καμία δικτυακή κλήση. Βλ. gn-measure.mjs (Ζ5, 29/11/2026).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  gnMeasureEnabled, gnSiteQueryUrl, parseItems, normTitle, compare, createGnMeasure,
} from "./gn-measure.mjs";
import { honestHeaders, HONEST_UA } from "./honest-headers.mjs";

const NOW = Date.parse("2026-11-29T12:00:00Z");
const item = (title, iso, desc = "x") =>
  `<item><title><![CDATA[${title}]]></title><pubDate>${new Date(iso).toUTCString()}</pubDate><description>${desc}</description></item>`;
const rss = (...items) => `<?xml version="1.0"?><rss><channel>${items.join("")}</channel></rss>`;

const PUB = rss(
  item("Σεισμός 4,2 Ρίχτερ στη Θεσσαλονίκη", "2026-11-29T10:00:00Z", "Μια μεγάλη περιγραφή του εκδότη με πολλές λέξεις"),
  item("Νέα μέτρα για τη στέγη", "2026-11-29T08:00:00Z"),
  item("Παλιό άρθρο", "2026-11-27T08:00:00Z"),
);
const GN = rss(
  item("Σεισμός 4,2 Ρίχτερ στη Θεσσαλονίκη - Seleo", "2026-11-29T10:05:00Z", "σύντομη"),
);

function fakeFetch(status, body) {
  const calls = [];
  const f = async (url, init) => {
    calls.push({ url, init });
    return { status, ok: status >= 200 && status < 300, text: async () => body };
  };
  f.calls = calls;
  return f;
}

test("κλειστή εκτός αν ζητηθεί, πάντα κλειστή στη γρήγορη λωρίδα", () => {
  assert.equal(gnMeasureEnabled({}, false), false);
  assert.equal(gnMeasureEnabled({ RELAY_MEASURE_GN: "1" }, false), true);
  assert.equal(gnMeasureEnabled({ RELAY_MEASURE_GN: "true" }, true), false);
});

test("το ερώτημα πάει ΜΟΝΟ στο news.google.com, με site: και when:1d", () => {
  const u = gnSiteQueryUrl("https://www.seleo.gr");
  assert.match(u, /^https:\/\/news\.google\.com\/rss\/search\?q=/);
  assert.equal(decodeURIComponent(u.split("q=")[1].split("&")[0]), "site:seleo.gr when:1d");
});

test("parseItems και normTitle", () => {
  const it = parseItems(PUB);
  assert.equal(it.length, 3);
  assert.equal(it[0].title, "Σεισμός 4,2 Ρίχτερ στη Θεσσαλονίκη");
  assert.equal(normTitle("Σεισμός 4,2 Ρίχτερ - Seleo", { google: true }), normTitle("ΣΕΙΣΜΟΣ 4,2 ρίχτερ"));
});

test("compare: κάλυψη, καθυστέρηση, περίληψη, μόνο στο 24ωρο", () => {
  const c = compare(parseItems(PUB), parseItems(GN), NOW);
  assert.equal(c.publisher24h, 2);
  assert.equal(c.matched, 1);
  assert.equal(c.delayMinutesMedian, 5);
  assert.equal(c.gnDescMedian, "σύντομη".length);
  assert.deepEqual(c.missingSample, ["Νέα μέτρα για τη στέγη"]);
});

test("ΕΝΑ ερώτημα ανά πηγή, με έντιμη ταυτότητα, μόνο σε rss, ως το όριο", async () => {
  const f = fakeFetch(200, GN);
  const m = createGnMeasure({ headers: honestHeaders("rss"), fetchImpl: f, now: () => NOW, max: 2 });
  await m.consider({ source: "A", kind: "rss", referer: "https://a.gr" }, PUB);
  await m.consider({ source: "W", kind: "wpjson", referer: "https://w.gr" }, "[]");
  await m.consider({ source: "B", kind: "rss", referer: "https://b.gr" }, PUB);
  await m.consider({ source: "C", kind: "rss", referer: "https://c.gr" }, PUB);
  assert.equal(f.calls.length, 2);
  for (const c of f.calls) {
    assert.match(c.url, /^https:\/\/news\.google\.com\//);
    assert.equal(c.init.headers["User-Agent"], HONEST_UA);
    assert.equal(c.init.headers.Referer, undefined);
  }
  assert.equal(m.summary().compared, 2);
});

for (const status of [429, 503]) {
  test(`${status} του Google: καμία επανάληψη, στάση για όλο το run`, async () => {
    const f = fakeFetch(status, "no");
    const m = createGnMeasure({ headers: honestHeaders("rss"), fetchImpl: f, now: () => NOW });
    await m.consider({ source: "A", kind: "rss", referer: "https://a.gr" }, PUB);
    await m.consider({ source: "B", kind: "rss", referer: "https://b.gr" }, PUB);
    assert.equal(f.calls.length, 1);
    assert.match(m.summary().stopped, new RegExp(String(status)));
  });
}

test("σφάλμα δικτύου δεν ρίχνει ποτέ (η συλλογή δεν σπάει)", async () => {
  const m = createGnMeasure({ headers: {}, fetchImpl: async () => { throw new Error("boom"); }, now: () => NOW });
  await m.consider({ source: "A", kind: "rss", referer: "https://a.gr" }, PUB);
  assert.equal(m.entries[0].error, "boom");
});

test("relay.mjs: η σύγκριση μόνο μετά από ροή ΑΠΟ ΤΟΝ ΕΚΔΟΤΗ, ποτέ σε κύριο στόχο Google", () => {
  const s = readFileSync(new URL("./relay.mjs", import.meta.url), "utf8");
  assert.match(s, /payload = await fetchPrimary\(t\);\s*(\/\/[^\n]*\n\s*)*if \(GN_MEASURE && !isGoogleNewsPrimary\(t\)\) await GN_MEASURE\.consider\(t, payload\);/);
  assert.match(s, /gnMeasureEnabled\(process\.env, FAST\)/);
});
