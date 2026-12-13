// Γραμμή 1 (χάρτης 7992, GO 13/12/2026): ανάγνωση της ΔΙΚΗΣ ΤΗΣ πόρτας ΜΙΑΣ πηγής που δεν μας αρνείται.
// ΜΟΝΟ ΣΤΟΝ ΚΛΑΔΟ line-1/athinorama-gap, ποτέ στο main. Καμία αποστολή στον fetcher, καμία cache, κανένα μυστικό.
//
// ΚΑΝΟΝΕΣ: έντιμο όνομα, μία μία, παύση ≥2 s, σκληρό ταβάνι αιτημάτων, και ΣΤΑΣΗ στην πρώτη άρνηση (401/403/429/503),
// στην πρώτη δοκιμασία bot και στο πρώτο σφάλμα δικτύου: καμία δεύτερη απόπειρα. Ανακατεύθυνση ΔΕΝ ακολουθείται.
// ⛔ ΔΗΜΟΣΙΟ ΑΠΟΘΕΤΗΡΙΟ: στο log μόνο πλήθη· το αποτέλεσμα βγαίνει κρυπτογραφημένο με δημόσιο κλειδί μιας χρήσης.
import { createCipheriv, createHash, publicEncrypt, randomBytes } from "node:crypto";
import { writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { gzipSync } from "node:zlib";
import { honestHeaders, isChallenge } from "./honest-headers.mjs";

/** Ο ΜΟΝΟΣ host που επιτρέπεται. Νέα πηγή = νέο commit με γραμμή χάρτη. ⛔ Η Athinorama αρνήθηκε (403, 13/12 22:31Z). */
export const HOST = "www.sportdog.gr";
export const MAX_REQUESTS = { list: 5, pages: 210 };
export const PAUSE_MS = 3_000;
const MAX_BODY = 600_000;
const REFUSAL = new Set([401, 403, 429, 503]);
const BOT_WALL = /_Incapsula_|captcha-delivery\.com|<title>\s*(Attention Required|Access denied|Verifying)/i;

/** Επιφύλαξη εξόρυξης κειμένου (TDMRep) ή «noai», σε κεφαλίδα ή meta: ΣΤΑΣΗ, το κρίνει ο χάρτης (8005). */
export const reservesTdm = (headers, body) =>
  headers.get("tdm-reservation")?.trim() === "1" ||
  /\bnoai\b/i.test(headers.get("x-robots-tag") ?? "") ||
  (body.slice(0, 200_000).match(/<meta\b[^>]*>/gi) ?? []).some(
    (m) => (/tdm-reservation/i.test(m) && /content=["']?1\b/i.test(m)) || (/name=["']?robots/i.test(m) && /\bnoai\b/i.test(m)),
  );
export const urlHash = (u) => createHash("sha1").update(u).digest("hex").slice(0, 10);
const locs = (xml, tag) =>
  [...xml.matchAll(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`, "gi"))].map((m) => ({
    loc: (m[1].match(/<loc>\s*(?:<!\[CDATA\[)?\s*([^<\]]+?)\s*(?:\]\]>)?\s*<\/loc>/i)?.[1] ?? "").replaceAll("&amp;", "&"),
    lastmod: m[1].match(/<lastmod>\s*([^<]+?)\s*<\/lastmod>/i)?.[1] ?? null,
  })).filter((x) => x.loc);
export const parseIndex = (xml) => locs(xml, "sitemap");
export const parseUrls = (xml) => locs(xml, "url");
/** Τα παιδιά ενός μήνα: ο μήνας γραμμένος στο ΟΝΟΜΑ του αρχείου (2026-12, 2026_12, 202612, year=2026&month=12). */
export const childrenOf = (index, months) =>
  index.filter(({ loc }) =>
    months.some((m) => {
      const [y, mm] = m.split("-");
      return new RegExp(`${y}[-_/]?0?${Number(mm)}(?!\\d)|year=${y}.*month=0?${Number(mm)}(?!\\d)`).test(loc);
    }),
  );

export function makeAsker({ max, host = HOST, fetchImpl = fetch, sleep = (ms) => new Promise((r) => setTimeout(r, ms)), pause = PAUSE_MS }) {
  const st = { requests: 0, codes: {}, stopped: null };
  let serverErrors = 0; // 5xx στη σειρά
  const ask = async (url, kind) => {
    if (st.stopped) return null;
    if (new URL(url).hostname !== host || new URL(url).protocol !== "https:") {
      st.codes.foreign = (st.codes.foreign ?? 0) + 1;
      return null;
    }
    if (st.requests >= max) {
      st.stopped = "ταβάνι αιτημάτων";
      return null;
    }
    if (st.requests > 0) await sleep(pause);
    st.requests += 1;
    try {
      const r = await fetchImpl(url, { headers: honestHeaders(kind), redirect: "manual", signal: AbortSignal.timeout(30_000) });
      st.codes[r.status] = (st.codes[r.status] ?? 0) + 1;
      const body = (await r.text()).slice(0, kind === "html" ? MAX_BODY : 20_000_000);
      if (REFUSAL.has(r.status)) st.stopped = `άρνηση HTTP ${r.status}`;
      else if (isChallenge(r.headers.get("cf-mitigated"), body) || BOT_WALL.test(body.slice(0, 4096))) st.stopped = "δοκιμασία bot";
      else if (reservesTdm(r.headers, body)) st.stopped = "επιφύλαξη TDM/AI";
      serverErrors = r.status >= 500 ? serverErrors + 1 : 0;
      if (serverErrors >= 2) st.stopped ??= `δύο HTTP ${r.status} στη σειρά`;
      return st.stopped || r.status !== 200 ? null : body;
    } catch (e) {
      st.stopped = `δίκτυο: ${e.name}`;
      return null;
    }
  };
  return { ask, st };
}

/** Φάση 1: με γνωστά παιδιά μόνο αυτά (1 αίτημα το καθένα)· αλλιώς robots, ευρετήριο, παιδιά των μηνών. */
export async function runList({ months, known = [], asker }) {
  if (known.length > 0) {
    const urls = [];
    for (const c of known) for (const u of parseUrls((await asker.ask(c, "sitemap")) ?? "")) urls.push({ ...u, child: c });
    return { children: known, urls };
  }
  const robots = await asker.ask(`https://${HOST}/robots.txt`, "none");
  const declared = [...(robots ?? "").matchAll(/^\s*sitemap:\s*(\S+)/gim)].map((m) => m[1]);
  const root = declared.find((u) => u.startsWith(`https://${HOST}/`)) ?? `https://${HOST}/sitemap.xml`;
  const index = await asker.ask(root, "sitemap");
  const names = parseIndex(index ?? "");
  const children = childrenOf(names, months);
  const urls = [];
  for (const c of children) {
    const xml = await asker.ask(c.loc, "sitemap");
    for (const u of parseUrls(xml ?? "")) urls.push({ ...u, child: c.loc });
  }
  return { robots, root, index: names, children: children.map((c) => c.loc), urls };
}

/** Φάση 2: ξανά τα παιδιά (το μητρώο των διευθύνσεων), μετά οι σελίδες με τα ζητούμενα αποτυπώματα. */
export async function runPages({ children, hashes, asker }) {
  const want = new Set(hashes);
  const todo = [];
  for (const c of children) {
    for (const u of parseUrls((await asker.ask(c, "sitemap")) ?? "")) if (want.delete(urlHash(u.loc))) todo.push(u);
  }
  const pages = [];
  for (const u of todo) {
    const html = await asker.ask(u.loc, "html");
    if (asker.st.stopped) break;
    pages.push({ ...u, html });
  }
  return { pages, notFound: want.size, planned: todo.length };
}

export function seal(obj, pem) {
  const key = randomBytes(32);
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key, iv);
  const body = Buffer.concat([c.update(gzipSync(JSON.stringify(obj))), c.final()]);
  return JSON.stringify({ k: publicEncrypt(pem, key).toString("base64"), iv: iv.toString("base64"), tag: c.getAuthTag().toString("base64"), body: body.toString("base64") });
}

const list = (s) => (s ?? "").split(",").map((x) => x.trim()).filter(Boolean);
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const phase = process.env.PHASE === "pages" ? "pages" : "list";
  const asker = makeAsker({ max: MAX_REQUESTS[phase] });
  const out = phase === "list"
    ? await runList({ months: list(process.env.MONTHS), known: list(process.env.CHILDREN), asker })
    : await runPages({ children: list(process.env.CHILDREN), hashes: list(process.env.HASHES), asker });
  out.st = asker.st;
  const n = phase === "list" ? `παιδιά ${out.children.length}, διευθύνσεις ${out.urls.length}` : `σελίδες ${out.pages.filter((p) => p.html).length} από ${out.planned}, δεν βρέθηκαν ${out.notFound}`;
  console.log(`${phase}: ${asker.st.requests} αιτήματα, κωδικοί ${JSON.stringify(asker.st.codes)}, ${n}, στάση: ${asker.st.stopped ?? "καμία"}`);
  writeFileSync("out.bin", seal(out, Buffer.from(process.env.PUBKEY, "base64").toString()));
}
