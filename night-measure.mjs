// Χάρτης 7986, μόνο ανάγνωση. DOORS: ένα έντιμο GET ανά εκδότη, καμία επανάληψη. GOOGLE: ένα ερώτημα
// ημέρας ανά τομέα, στάση στο πρώτο 429/503. Τα σώματα βγαίνουν ΜΟΝΟ κρυπτογραφημένα· στο log πλήθη.
import { createCipheriv, publicEncrypt, randomBytes } from "node:crypto";
import { writeFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { honestHeaders } from "./honest-headers.mjs";
const out = [];
const get = async (name, url, kind) => {
  const r = { name, url, at: new Date().toISOString() };
  try {
    const res = await fetch(url, { headers: honestHeaders(kind), redirect: "follow", signal: AbortSignal.timeout(25_000) });
    const body = await res.text();
    Object.assign(r, { status: res.status, final: res.url, type: res.headers.get("content-type"), server: res.headers.get("server"), cf: res.headers.get("cf-mitigated"), bytes: body.length, body: body.slice(0, 2_500_000) });
  } catch (e) {
    r.error = `${e.name} ${e.cause?.code ?? ""}`;
  }
  out.push(r);
  const n = (re) => (r.body?.match(re) ?? []).length;
  console.log(`${name}: ${r.status ?? r.error} · ${r.type ?? "-"} · ${r.bytes ?? 0} B · item ${n(/<item[\s>]/g)} · url ${n(/<url[\s>]/g)}${r.cf ? " · challenge" : ""}`);
  return r;
};
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
const list = JSON.parse(process.env.LIST);
if (process.env.MODE === "doors") {
  for (const [name, url, kind] of list) {
    if (/(^|\.)google\.com$/.test(new URL(url).hostname)) throw new Error("όχι Google εδώ");
    await get(name, url, kind);
    await wait(1500);
  }
} else {
  const day = process.env.DAY;
  const next = new Date(Date.parse(`${day}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
  for (const [name, domain] of list) {
    const q = encodeURIComponent(`site:${domain} after:${day} before:${next}`);
    const r = await get(name, `https://news.google.com/rss/search?q=${q}&hl=el&gl=GR&ceid=GR:el`, "rss");
    if (r.status === 429 || r.status === 503) {
      console.log("ΣΤΑΣΗ");
      break;
    }
    await wait(5000);
  }
}
const key = randomBytes(32);
const iv = randomBytes(12);
const c = createCipheriv("aes-256-gcm", key, iv);
const body = Buffer.concat([c.update(gzipSync(JSON.stringify(out))), c.final()]);
writeFileSync("out.bin", JSON.stringify({ k: publicEncrypt(Buffer.from(process.env.PUBKEY, "base64").toString(), key).toString("base64"), iv: iv.toString("base64"), tag: c.getAuthTag().toString("base64"), body: body.toString("base64") }));
