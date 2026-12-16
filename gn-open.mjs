// Χάρτης 06:47Z 16/12/2026 (Α): ΜΟΝΟ στον κλάδο line-3/gn-open, ΔΕΝ μπαίνει στο main.
// Ερώτημα: δίνει η Google το ΙΔΙΟ ID (σύνδεσμο news.google.com) για το ίδιο άρθρο σε when:1d και when:7d;
// (1) 6 λήψεις RSS (3 πηγές άρνησης × 1d/7d), έντιμη ταυτότητα, μία φορά· ζεύγη με ίδιο τίτλο.
// (2) Η μνήμη gn-links της cache: διευθύνσεις εκδότη που λύθηκαν από >1 διαφορετικό σύνδεσμο Google.
// Στο log ΜΟΝΟ πλήθη· 0 σύνδεσμοι, 0 τίτλοι. Τα ζεύγη πάνε κρυπτογραφημένα στο artifact.
import { createCipheriv, publicEncrypt, randomBytes } from "node:crypto";
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { honestHeaders } from "./honest-headers.mjs";
import { primaryItems } from "./link-memo.mjs";

const SOURCES = ["Liberal.gr", "OTA VOICE", "Imerisia"];
// Χάρτης 8188: προέλεγχος της Διαβούλευσης. Με DOMAIN μόνο αυτό: πλήθη σε 1d/7d και ηλικία του νεότερου.
if (process.env.DOMAIN) {
  const q = (w) => `https://news.google.com/rss/search?q=site%3A${encodeURIComponent(process.env.DOMAIN)}%20when%3A${w}&hl=el&gl=GR&ceid=GR:el`;
  const res = {};
  for (const w of ["1d", "7d"]) {
    const r = await fetch(q(w), { headers: honestHeaders("rss"), signal: AbortSignal.timeout(20000) });
    const it = r.ok ? primaryItems(await r.text()) : [];
    const newest = it.length && Number.isFinite(it[0].t) ? ((Date.now() - it[0].t) / 3_600_000).toFixed(1) : "-";
    console.log(`${process.env.DOMAIN} ${w}: HTTP ${r.status}, στοιχεία ${it.length}, νεότερο πριν από ${newest} ώρες, με τίτλο ${it.filter((x) => x.title.replace(/(?:^|\s+)-\s+[^-]*$/, "").trim()).length}`);
    res[w] = it.map((x) => ({ title: x.title, t: x.t }));
    if (r.status === 429 || r.status === 503) break;
    await new Promise((ok) => setTimeout(ok, 3000));
  }
  const key = randomBytes(32), iv = randomBytes(12), c = createCipheriv("aes-256-gcm", key, iv);
  const body = Buffer.concat([c.update(JSON.stringify(res)), c.final()]);
  const pem = Buffer.from(process.env.PUBKEY, "base64").toString();
  writeFileSync("out.bin", JSON.stringify({ k: publicEncrypt(pem, key).toString("base64"), iv: iv.toString("base64"), tag: c.getAuthTag().toString("base64"), body: body.toString("base64") }));
  process.exit(0);
}
const targets = JSON.parse(readFileSync("targets.json", "utf8"));
const idOf = (l) => (l.match(/\/articles\/([^?]+)/) ?? [])[1] ?? l;
const norm = (s) => s.replace(/\s+-\s+[^-]*$/, "").replace(/\s+/g, " ").trim().toLowerCase();
const out = { feeds: {}, memo: {} };

for (const s of SOURCES) {
  const t = targets.find((x) => x.source === s && x.wideUrl);
  if (!t) { console.log(`${s}: κανένας στόχος Google`); continue; }
  const got = {};
  for (const [w, url] of [["1d", t.url], ["7d", t.wideUrl]]) {
    try {
      const r = await fetch(url, { headers: honestHeaders("rss"), signal: AbortSignal.timeout(20000) });
      got[w] = r.ok ? primaryItems(await r.text()) : [];
      console.log(`${s} ${w}: HTTP ${r.status}, στοιχεία ${got[w].length}`);
      if (r.status === 429 || r.status === 503) { console.log("ΣΤΑΣΗ: η Google αρνήθηκε· καμία άλλη ερώτηση"); break; }
    } catch (e) { console.log(`${s} ${w}: σφάλμα ${e.name}`); got[w] = []; }
    await new Promise((ok) => setTimeout(ok, 3000));
  }
  const a = new Map((got["1d"] ?? []).map((i) => [norm(i.title), i]));
  const pairs = [];
  for (const i of got["7d"] ?? []) { const j = a.get(norm(i.title)); if (j) pairs.push({ title: i.title, d1: j.link, d7: i.link, t1: j.t, t7: i.t }); }
  const same = pairs.filter((p) => idOf(p.d1) === idOf(p.d7)).length;
  console.log(`${s}: ζεύγη ίδιου τίτλου ${pairs.length} · ίδιο ID ${same} · διαφορετικό ID ${pairs.length - same} · ίδια ώρα ${pairs.filter((p) => p.t1 === p.t7).length}`);
  out.feeds[s] = pairs;
  if (got["1d"] === undefined || got["7d"] === undefined) break;
}

if (existsSync("gn-links.json")) {
  const m = JSON.parse(readFileSync("gn-links.json", "utf8"));
  let urls = 0, multi = 0, keys = 0;
  for (const [s, e] of Object.entries(m.t ?? {})) {
    const by = new Map();
    for (const [k, v] of Object.entries(e)) { if (!Array.isArray(v) || !v[0]) continue; keys++; by.set(v[0], (by.get(v[0]) ?? 0) + 1); }
    const mm = [...by.values()].filter((n) => n > 1).length;
    urls += by.size; multi += mm;
    if (mm) out.memo[s] = mm;
  }
  console.log(`μνήμη gn-links: σύνδεσμοι Google ${keys} · διευθύνσεις εκδότη ${urls} · με >1 σύνδεσμο Google ${multi} σε ${Object.keys(out.memo).length} πηγές`);
} else console.log("μνήμη gn-links: λείπει");

const key = randomBytes(32), iv = randomBytes(12), c = createCipheriv("aes-256-gcm", key, iv);
const body = Buffer.concat([c.update(JSON.stringify(out)), c.final()]);
const pem = Buffer.from(process.env.PUBKEY, "base64").toString();
writeFileSync("out.bin", JSON.stringify({ k: publicEncrypt(pem, key).toString("base64"), iv: iv.toString("base64"), tag: c.getAuthTag().toString("base64"), body: body.toString("base64") }));
