// Τρέχει χωρίς καμία εξάρτηση:  node --test
// Καμία δικτυακή κλήση. Βλ. ua-measure.mjs (Ζ5, 29/11/2026).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  HONEST_UA, honestHeaders, measureEnabled, probeOnce, classify,
  countItems, measuredPrimary, summarize,
} from "./ua-measure.mjs";

const RSS = '<?xml version="1.0"?><rss><channel><item><title>a</title></item><item><title>b</title></item></channel></rss>';
const CHALLENGE = "<!DOCTYPE html><html><head><title>Just a moment...</title></head><body></body></html>";

function fakeResponse(status, body, headers = {}) {
  const h = new Map(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v]));
  return { status, ok: status >= 200 && status < 300, text: async () => body, headers: { get: (k) => h.get(k.toLowerCase()) ?? null } };
}
function countingFetch(status, body, headers) {
  const calls = [];
  const f = async (url, init) => {
    calls.push({ url, init });
    return fakeResponse(status, body, headers);
  };
  f.calls = calls;
  return f;
}
const noSleep = async () => {};

test("το έντιμο UA είναι ακριβώς το Β1 του κορμού", () => {
  assert.equal(HONEST_UA, "tokastoraki-fetcher/1.0 (+https://tokastoraki.gr)");
});

test("οι έντιμες κεφαλίδες: κανένα Referer, κανένα Sec-*, κανένα Mozilla/Chrome", () => {
  for (const kind of ["rss", "sitemap", "wpjson", "html", "άγνωστο"]) {
    const h = honestHeaders(kind);
    assert.deepEqual(Object.keys(h).sort(), ["Accept", "Accept-Language", "User-Agent"]);
    assert.equal(h["User-Agent"], HONEST_UA);
    assert.doesNotMatch(JSON.stringify(h), /Mozilla|Chrome|Referer|Sec-/i);
  }
});

test("η μέτρηση είναι κλειστή εκτός αν ζητηθεί, και πάντα κλειστή στη γρήγορη λωρίδα", () => {
  assert.equal(measureEnabled({}, false), false);
  assert.equal(measureEnabled({ RELAY_MEASURE_UA: "" }, false), false);
  assert.equal(measureEnabled({ RELAY_MEASURE_UA: "false" }, false), false);
  assert.equal(measureEnabled({ RELAY_MEASURE_UA: "1" }, false), true);
  assert.equal(measureEnabled({ RELAY_MEASURE_UA: "true" }, false), true);
  assert.equal(measureEnabled({ RELAY_MEASURE_UA: "1" }, true), false);
});

for (const status of [403, 401, 429, 503]) {
  test(`probeOnce: ${status} ⇒ ΕΝΑ αίτημα, καμία επανάληψη`, async () => {
    const f = countingFetch(status, "no");
    const r = await probeOnce("https://x.gr/feed", honestHeaders("rss"), { kind: "rss", fetchImpl: f });
    assert.equal(f.calls.length, 1);
    assert.equal(r.status, status);
  });
}

test("probeOnce στέλνει τις έντιμες κεφαλίδες χωρίς Referer", async () => {
  const f = countingFetch(200, RSS);
  await probeOnce("https://x.gr/feed", honestHeaders("rss"), { kind: "rss", fetchImpl: f });
  const sent = f.calls[0].init.headers;
  assert.equal(sent["User-Agent"], HONEST_UA);
  assert.equal(sent.Referer, undefined);
});

test("probeOnce: πρόκληση Cloudflare αναγνωρίζεται από κεφαλίδα και από σώμα", async () => {
  const a = await probeOnce("u", {}, { kind: "rss", fetchImpl: countingFetch(403, "x", { "cf-mitigated": "challenge" }) });
  assert.equal(a.challenge, true);
  const b = await probeOnce("u", {}, { kind: "rss", fetchImpl: countingFetch(503, CHALLENGE) });
  assert.equal(b.challenge, true);
  const c = await probeOnce("u", {}, { kind: "rss", fetchImpl: countingFetch(200, CHALLENGE) });
  assert.equal(c.wall, true);
});

test("probeOnce δεν ρίχνει σφάλμα σε αποτυχία δικτύου", async () => {
  const r = await probeOnce("u", {}, { kind: "rss", fetchImpl: async () => { throw new Error("boom"); } });
  assert.equal(r.status, null);
  assert.equal(r.error, "boom");
});

test("countItems ανά είδος", () => {
  assert.equal(countItems("rss", RSS), 2);
  assert.equal(countItems("sitemap", "<urlset><url><loc>a</loc></url><url><loc>b</loc></url></urlset>"), 2);
  assert.equal(countItems("wpjson", "[1,2,3]"), 3);
  assert.equal(countItems("wpjson", "{}"), null);
  assert.equal(countItems("html", "<html>"), null);
});

test("classify: οι τέσσερις ετυμηγορίες", () => {
  const ok = { status: 200 };
  assert.equal(classify(ok, ok), "honest-ok");
  assert.equal(classify({ status: 403 }, ok), "honest-refused");
  assert.equal(classify({ status: 503, challenge: true }, ok), "honest-refused");
  assert.equal(classify({ status: 200, wall: true }, ok), "honest-refused");
  assert.equal(classify({ status: 403 }, { status: 403 }), "both-refused");
  assert.equal(classify({ status: null, error: "timeout" }, ok), "uncertain");
  assert.equal(classify({ status: 503 }, ok), "uncertain");
});

test("measuredPrimary κλειστή: ΚΑΝΕΝΑ έντιμο αίτημα, καμία καταγραφή", async () => {
  let probes = 0;
  const rec = [];
  const out = await measuredPrimary({
    target: { source: "S", kind: "rss", url: "u" }, enabled: false,
    chromeCall: async () => RSS, record: (e) => rec.push(e),
    probe: async () => { probes++; return { status: 200 }; }, sleep: noSleep,
  });
  assert.equal(out, RSS);
  assert.equal(probes, 0);
  assert.equal(rec.length, 0);
});

test("measuredPrimary ανοιχτή: έντιμη ΠΡΩΤΗ, ακριβώς μία, και η ύλη είναι του Chrome", async () => {
  const order = [];
  const rec = [];
  const out = await measuredPrimary({
    target: { source: "S", kind: "rss", url: "u", referer: "https://s.gr" }, enabled: true,
    probe: async (url, headers) => { order.push(["honest", url, headers.Referer]); return { status: 403 }; },
    chromeCall: async (observe) => { order.push(["chrome"]); observe({ status: 200 }); return RSS; },
    record: (e) => rec.push(e), sleep: noSleep,
  });
  assert.equal(out, RSS);
  assert.deepEqual(order, [["honest", "u", undefined], ["chrome"]]);
  assert.equal(rec.length, 1);
  assert.equal(rec[0].verdict, "honest-refused");
  assert.equal(rec[0].chrome.items, 2);
});

test("measuredPrimary: στόχος Google με wideUrl μετρά το wideUrl", async () => {
  let asked;
  await measuredPrimary({
    target: { source: "G", kind: "rss", url: "day", wideUrl: "week" }, enabled: true,
    probe: async (url) => { asked = url; return { status: 200 }; },
    chromeCall: async () => RSS, record: () => {}, sleep: noSleep,
  });
  assert.equal(asked, "week");
});

test("measuredPrimary: άρνηση Chrome καταγράφεται με το ΠΡΩΤΟ status και το σφάλμα ξαναρίχνεται", async () => {
  const rec = [];
  const err = Object.assign(new Error("publisher HTTP 503"), { status: 503, snippet: "<!DOCTYPE html><html><head><title>Just a moment...</title>" });
  await assert.rejects(
    measuredPrimary({
      target: { source: "S", kind: "rss", url: "u" }, enabled: true,
      probe: async () => ({ status: 403 }),
      chromeCall: async (observe) => { observe({ status: 403 }); observe({ status: 503 }); throw err; },
      record: (e) => rec.push(e), sleep: noSleep,
    }),
    err,
  );
  assert.equal(rec[0].chrome.status, 403);
  assert.equal(rec[0].chrome.challenge, true);
  assert.equal(rec[0].verdict, "both-refused");
});

test("summarize μετρά ετυμηγορίες", () => {
  assert.deepEqual(summarize([{ verdict: "honest-ok" }, { verdict: "both-refused" }, { verdict: "honest-ok" }]),
    { "honest-ok": 2, "honest-refused": 0, "both-refused": 1, uncertain: 0 });
});

// Φρουροί πάνω στο κείμενο: η καλωδίωση στο relay.mjs και στα workflows.
const RELAY = readFileSync(new URL("./relay.mjs", import.meta.url), "utf8");
test("relay.mjs: η μέτρηση ανοίγει ΜΟΝΟ από measureEnabled(process.env, FAST)", () => {
  assert.match(RELAY, /const MEASURING = measureEnabled\(process\.env, FAST\);/);
  assert.match(RELAY, /enabled: MEASURING,/);
  assert.equal((RELAY.match(/probeOnce/g) || []).length, 0, "το relay.mjs δεν καλεί ποτέ μόνο του έντιμο αίτημα");
});
test("relay-fast.yml δεν ανοίγει ποτέ τη μέτρηση", () => {
  const fast = readFileSync(new URL("./.github/workflows/relay-fast.yml", import.meta.url), "utf8");
  assert.doesNotMatch(fast, /RELAY_MEASURE_UA|measure_ua/);
});
test("relay.yml: η είσοδος έχει προεπιλογή false", () => {
  const y = readFileSync(new URL("./.github/workflows/relay.yml", import.meta.url), "utf8");
  assert.match(y, /measure_ua:[\s\S]*?type: boolean[\s\S]*?default: false/);
  assert.match(y, /RELAY_MEASURE_UA: \$\{\{ inputs\.measure_ua && '1' \|\| '' \}\}/);
});
