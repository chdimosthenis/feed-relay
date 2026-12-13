/**
 * Γραμμή 3 · gap_measure (χάρτης GO 7963, 13/12/2026): πόσα από όσα έχασε μια πηγή υπάρχουν
 * σε τρία δημόσια ευρετήρια. ΜΟΝΟ ΜΕΤΡΗΣΗ: καμία αποστολή στον fetcher, κανένα μυστικό.
 *
 * ΚΑΝΟΝΕΣ: κανένα αίτημα στον εκδότη (ο host ελέγχεται πριν από κάθε κλήση και οι
 * ανακατευθύνσεις δεν ακολουθούνται)· έντιμη ταυτότητα· ένα αίτημα ανά ερώτημα, καμία
 * επανάληψη· 429 ή 503 = στάση για τον συγκεκριμένο δρόμο. Στο log μόνο πλήθη.
 */
import { writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { honestHeaders } from "./honest-headers.mjs";
import { parseGnItems } from "./gn-sites.mjs";

export const ALLOWED = ["api.gdeltproject.org", "news.google.com", "web.archive.org"];
const compact = (d) => d.replaceAll("-", "");
const nextDay = (d) => new Date(Date.parse(`${d}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);

export function plan(domain, days, from, to) {
  const out = [];
  for (const d of days) {
    out.push({
      road: "gdelt", day: d,
      url: `https://api.gdeltproject.org/api/v2/doc/doc?query=${encodeURIComponent(`domainis:${domain}`)}` +
        `&mode=artlist&format=json&maxrecords=250&sort=dateasc&startdatetime=${compact(d)}000000&enddatetime=${compact(d)}235959`,
    });
    out.push({
      road: "google", day: d,
      url: `https://news.google.com/rss/search?q=${encodeURIComponent(`site:${domain} after:${d} before:${nextDay(d)}`)}&hl=el&gl=GR&ceid=GR:el`,
    });
  }
  out.push({
    road: "ia", day: `${from}..${to}`,
    url: `https://web.archive.org/cdx/search/cdx?url=${encodeURIComponent(domain)}%2F*&from=${compact(from)}&to=${compact(to)}` +
      `&output=json&fl=timestamp,original,statuscode,mimetype&collapse=urlkey&limit=20000`,
  });
  return out;
}

export function parseBody(road, body) {
  if (road === "google") return parseGnItems(body);
  if (!body.trim()) return [];
  const j = JSON.parse(body);
  if (road === "gdelt") return (j.articles ?? []).map((a) => ({ url: a.url, title: a.title, at: a.seendate }));
  return j.slice(1).map(([at, url, status, mime]) => ({ at, url, status, mime }));
}

export async function run(steps, { fetchImpl = fetch, pause = 6_000 } = {}) {
  const stopped = {};
  const out = [];
  for (const s of steps) {
    const host = new URL(s.url).hostname;
    if (!ALLOWED.includes(host)) throw new Error(`εκτός λίστας: ${host}`);
    if (stopped[s.road]) {
      out.push({ ...s, skipped: stopped[s.road] });
      continue;
    }
    const r = { ...s };
    try {
      const res = await fetchImpl(s.url, {
        headers: honestHeaders(s.road === "google" ? "rss" : "wpjson"),
        redirect: "manual",
        signal: AbortSignal.timeout(90_000),
      });
      const body = await res.text();
      Object.assign(r, { status: res.status, bytes: body.length });
      if (res.status === 429 || res.status === 503) stopped[s.road] = `στάση ${res.status}`;
      if (res.status === 200) {
        try {
          r.items = parseBody(s.road, body);
        } catch (e) {
          r.error = `${e.name}: ${body.slice(0, 160)}`;
        }
      }
    } catch (e) {
      r.error = String(e?.message ?? e).slice(0, 160);
    }
    out.push(r);
    await new Promise((ok) => setTimeout(ok, pause));
  }
  return out;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const e = process.env;
  const out = await run(plan(e.DOMAIN, e.DAYS.split(","), e.FROM, e.TO));
  for (const r of out)
    console.log(`${r.road} ${r.day}: ${r.skipped ?? `HTTP ${r.status ?? "-"} · ${r.bytes ?? 0} B · στοιχεία ${r.items?.length ?? "-"}${r.error ? ` · ${r.error}` : ""}`}`);
  writeFileSync("gap-measure.json", JSON.stringify(out));
}
