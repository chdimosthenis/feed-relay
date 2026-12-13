import { test } from "node:test";
import assert from "node:assert/strict";
import { constants, createDecipheriv, generateKeyPairSync, privateDecrypt } from "node:crypto";
import { gunzipSync } from "node:zlib";
import { HONEST_UA } from "./honest-headers.mjs";
import { HOST, PAUSE_MS, childrenOf, makeAsker, runList, runPages, seal, urlHash } from "./door-read.mjs";

const B = `https://${HOST}`;
const site = (map, seen = []) => async (url, opt) => {
  seen.push({ url, opt });
  const v = map[url] ?? [404, "no"];
  return new Response(v[1], { status: v[0], headers: v[2] ?? {} });
};
const ask = (map, max = 50, seen = [], slept = []) =>
  makeAsker({ max, fetchImpl: site(map, seen), sleep: async (ms) => void slept.push(ms) });
const child = (...u) => `<urlset>${u.map((x) => `<url><loc>${x}</loc><lastmod>2026-12-02T10:00:00+02:00</lastmod></url>`).join("")}</urlset>`;

test("φάση 1: robots, δηλωμένο ευρετήριο, ΜΟΝΟ τα παιδιά των μηνών, έντιμο όνομα, παύση", async () => {
  const seen = [], slept = [];
  const a = ask({
    [`${B}/robots.txt`]: [200, `Sitemap: ${B}/sm.xml`],
    [`${B}/sm.xml`]: [200, `<sitemapindex>${["2026-1", "2026-11", "2026-12"].map((m) => `<sitemap><loc>${B}/s-${m}.xml</loc></sitemap>`).join("")}</sitemapindex>`],
    [`${B}/s-2026-11.xml`]: [200, child(`${B}/a/`)],
    [`${B}/s-2026-12.xml`]: [200, child(`${B}/b/`, `${B}/c/`)],
  }, 5, seen, slept);
  const r = await runList({ months: ["2026-11", "2026-12"], asker: a });
  assert.deepEqual(r.urls.map((u) => u.loc), [`${B}/a/`, `${B}/b/`, `${B}/c/`]);
  assert.equal(a.st.requests, 4);
  assert.ok(seen.every((s) => s.opt.headers["User-Agent"] === HONEST_UA && s.opt.redirect === "manual"));
  assert.ok(slept.length === 3 && slept.every((ms) => ms === PAUSE_MS) && PAUSE_MS >= 2000);
});

test("μήνας 1 δεν πιάνει τους 10, 11, 12", () => {
  const ix = ["2026-01", "2026-1", "2026-10", "2026_12", "202611"].map((m) => ({ loc: `x/${m}.xml` }));
  assert.equal(childrenOf(ix, ["2026-01"]).length, 2);
  assert.equal(childrenOf(ix, ["2026-11", "2026-12"]).length, 2);
});

for (const [name, v] of [["403", [403, "no"]], ["429", [429, ""]], ["503", [503, ""]], ["401", [401, ""]],
  ["δοκιμασία Cloudflare σε 200", [200, "<html><title>Just a moment...</title>"]], ["κεφαλίδα cf-mitigated", [200, "x", { "cf-mitigated": "challenge" }]],
  ["κεφαλίδα tdm-reservation", [200, "x", { "tdm-reservation": "1" }]], ["meta tdm-reservation", [200, '<meta name="tdm-reservation" content="1">']],
  ["meta noai", [200, '<meta name="robots" content="index, noai">']]])
  test(`ΣΤΑΣΗ στην πρώτη άρνηση: ${name}`, async () => {
    const seen = [];
    const a = ask({ [`${B}/s.xml`]: [200, child(`${B}/1/`, `${B}/2/`, `${B}/3/`)], [`${B}/1/`]: [200, "<html>ok"], [`${B}/2/`]: v, [`${B}/3/`]: [200, "<html>ok"] }, 50, seen);
    const r = await runPages({ children: [`${B}/s.xml`], hashes: [1, 2, 3].map((i) => urlHash(`${B}/${i}/`)), asker: a });
    assert.ok(a.st.stopped);
    assert.equal(r.pages.length, 1);
    assert.ok(!seen.some((s) => s.url.endsWith("/3/")));
  });

test("404 δεν σταματά, μόνο λείπει· ανακατεύθυνση δεν ακολουθείται", async () => {
  const a = ask({ [`${B}/s.xml`]: [200, child(`${B}/1/`, `${B}/2/`, `${B}/3/`)], [`${B}/2/`]: [301, "", { location: "https://other.gr/" }], [`${B}/3/`]: [200, "<html>ok"] });
  const r = await runPages({ children: [`${B}/s.xml`], hashes: [1, 2, 3].map((i) => urlHash(`${B}/${i}/`)), asker: a });
  assert.deepEqual(r.pages.map((p) => Boolean(p.html)), [false, false, true]);
  assert.equal(a.st.stopped, null);
});

test("ταβάνι αιτημάτων και ξένος host: κανένα αίτημα", async () => {
  const seen = [];
  const a = ask({}, 2, seen);
  for (const p of ["/1", "/2", "/3"]) await a.ask(B + p, "html");
  assert.equal(seen.length, 2);
  const b = ask({}, 9, seen);
  await b.ask("https://liberal.gr/x", "html");
  assert.equal(seen.length, 2);
});

test("σφάλμα δικτύου = στάση, καμία επανάληψη", async () => {
  let n = 0;
  const a = makeAsker({ max: 9, sleep: async () => {}, fetchImpl: async () => { n++; throw new TypeError("x"); } });
  await a.ask(`${B}/1`, "html"); await a.ask(`${B}/2`, "html");
  assert.equal(n, 1);
});

test("το κλειδωμένο αποτέλεσμα ανοίγει μόνο με το ιδιωτικό", () => {
  const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048, publicKeyEncoding: { type: "spki", format: "pem" }, privateKeyEncoding: { type: "pkcs8", format: "pem" } });
  const raw = seal({ t: "τίτλος" }, publicKey);
  assert.ok(!raw.includes("τίτλος"));
  const o = JSON.parse(raw), b = (s) => Buffer.from(s, "base64");
  const d = createDecipheriv("aes-256-gcm", privateDecrypt({ key: privateKey, padding: constants.RSA_PKCS1_OAEP_PADDING }, b(o.k)), b(o.iv));
  d.setAuthTag(b(o.tag));
  assert.deepEqual(JSON.parse(gunzipSync(Buffer.concat([d.update(b(o.body)), d.final()]))), { t: "τίτλος" });
});

test("φάση 1 με γνωστό παιδί: ένα αίτημα, ούτε robots ούτε ευρετήριο", async () => {
  const seen = [];
  const a = ask({ [`${B}/sm19.xml`]: [200, child(`${B}/a/`, `${B}/b/`)] }, 5, seen);
  const r = await runList({ months: [], known: [`${B}/sm19.xml`], asker: a });
  assert.equal(r.urls.length, 2);
  assert.deepEqual(seen.map((s) => s.url), [`${B}/sm19.xml`]);
});

test("κοινή σελίδα με robots index,follow και tdm 0 δεν σταματά", async () => {
  const a = ask({ [`${B}/1/`]: [200, '<meta name="robots" content="index, follow"><meta name="tdm-reservation" content="0">'] });
  assert.ok(await a.ask(`${B}/1/`, "html"));
  assert.equal(a.st.stopped, null);
});

test("δύο 500 στη σειρά σταματούν, ένα ανάμεσα σε καλές όχι", async () => {
  const seen = [];
  const a = ask({ [`${B}/1`]: [500, ""], [`${B}/2`]: [200, "ok"], [`${B}/3`]: [500, ""], [`${B}/4`]: [502, ""], [`${B}/5`]: [200, "ok"] }, 50, seen);
  for (const i of [1, 2]) await a.ask(`${B}/${i}`, "html");
  assert.equal(a.st.stopped, null);
  for (const i of [3, 4, 5]) await a.ask(`${B}/${i}`, "html");
  assert.match(a.st.stopped, /δύο HTTP 502/);
  assert.equal(seen.length, 4);
});
