/**
 * Ζ5 · ΜΕΤΡΗΣΗ ΖΕΥΓΟΥΣ: έντιμη ταυτότητα δίπλα στον Chrome, μέσα στο ΙΔΙΟ run.
 *
 * ΓΙΑΤΙ ΕΔΩ ΚΑΙ ΟΧΙ ΣΤΟ probe.yml Ή ΑΠΟ ΤΟΝ ΥΠΟΛΟΓΙΣΤΗ. Δύο μαθήματα της 29/11:
 *   1. Ζ4: η προ-μέτρηση από άλλον καλούντα (ingress ATH) έδειξε 7/7 να δέχονται το
 *      έντιμο όνομα· ο πραγματικός κύκλος έδειξε 3 να το αρνούνται 16/16. Ο μάρτυρας
 *      είναι η πραγματική διαδρομή, τίποτε άλλο.
 *   2. Βάση 30 runs του relay: οκτώ εκδότες δέχονται ή αρνούνται ανάλογα με τη
 *      διεύθυνση IP του runner, όλοι μαζί στα ίδια runs. Αίτημα από άλλο run λέει
 *      άλλη ετυμηγορία. Άρα έντιμη και Chrome φεύγουν από το ίδιο run, ίδια στιγμή.
 *
 * ΚΑΝΟΝΕΣ (κανάλι 6984, σχέδιο ΣΧΕΔΙΟ-Ζ5-RELAY-UA-ΓΡΑΜΜΗ-3-2026-11-29.md):
 *   - ΕΝΑ έντιμο αίτημα ανά στόχο, ΚΑΜΙΑ επανάληψη (ούτε σε 503). Το σώμα πετιέται.
 *   - Η έντιμη φεύγει ΠΡΩΤΗ, για να μην τη χαλάσει ένα προηγούμενο χτύπημα.
 *   - Η ύλη που πάει στον fetcher είναι ΠΑΝΤΑ του κανονικού αιτήματος: η μέτρηση δεν
 *     αλλάζει τη συλλογή.
 *   - Κλειστή εκτός αν το run ξεκίνησε με `measure_ua=true`, και πάντα κλειστή στη
 *     γρήγορη λωρίδα.
 */
import { isHtmlWall } from "./html-wall.mjs";

/** ΙΔΙΟ string με το HONEST_UA του `lib/lane-request.ts` στον κορμό (Β1, 12/11).
 * Αλλαγή εκεί θέλει αλλαγή εδώ· το τεστ το πινώνει. */
export const HONEST_UA = "tokastoraki-fetcher/1.0 (+https://tokastoraki.gr)";

const ACCEPT = {
  wpjson: "application/json, text/plain, */*",
  html: "text/html,*/*",
  rss: "application/rss+xml, application/xml;q=0.9, */*;q=0.8",
  sitemap: "application/xml, text/xml;q=0.9, */*;q=0.8",
};

/** ΜΟΝΟ έντιμο UA, τύπος που διαβάζουμε και γλώσσα. ΚΑΝΕΝΑ Referer, κανένα Sec-*. */
export function honestHeaders(kind) {
  return {
    "User-Agent": HONEST_UA,
    Accept: ACCEPT[kind] ?? "*/*",
    "Accept-Language": "el-GR,el;q=0.9,en;q=0.8",
  };
}

export function measureEnabled(env, fast) {
  if (fast) return false;
  const v = String(env?.RELAY_MEASURE_UA ?? "").trim().toLowerCase();
  return v === "1" || v === "true";
}

export function isChallenge(cfMitigated, body) {
  if (String(cfMitigated ?? "").toLowerCase() === "challenge") return true;
  return /<title>\s*Just a moment/i.test(String(body ?? "").slice(0, 4096));
}

export function countItems(kind, body) {
  const s = String(body ?? "");
  if (kind === "rss") return (s.match(/<(item|entry)[\s>]/gi) || []).length;
  if (kind === "sitemap") return (s.match(/<(url|sitemap)[\s>]/gi) || []).length;
  if (kind === "wpjson") {
    try {
      const j = JSON.parse(s);
      return Array.isArray(j) ? j.length : null;
    } catch {
      return null;
    }
  }
  return null;
}

/** ΕΝΑ αίτημα, χωρίς επανάληψη. Δεν ρίχνει ποτέ σφάλμα: ό,τι συμβεί καταγράφεται. */
export async function probeOnce(url, headers, { kind, fetchImpl = fetch, timeoutMs = 20_000 } = {}) {
  const t0 = Date.now();
  try {
    const res = await fetchImpl(url, {
      headers,
      redirect: "follow",
      signal: AbortSignal.timeout(timeoutMs),
    });
    const body = await res.text().catch(() => "");
    const cfMitigated = res.headers?.get?.("cf-mitigated") ?? null;
    return {
      status: res.status,
      bytes: body.length,
      items: res.ok ? countItems(kind, body) : null,
      wall: res.ok ? isHtmlWall(kind, body) : false,
      challenge: isChallenge(cfMitigated, body),
      server: res.headers?.get?.("server") ?? null,
      cfRay: res.headers?.get?.("cf-ray") ?? null,
      ms: Date.now() - t0,
      error: null,
    };
  } catch (e) {
    return {
      status: null, bytes: 0, items: null, wall: false, challenge: false,
      server: null, cfRay: null, ms: Date.now() - t0,
      error: e?.name === "TimeoutError" ? "timeout" : String(e?.message ?? e),
    };
  }
}

const REFUSAL = new Set([401, 403, 429]);

/** Η ετυμηγορία ΜΙΑΣ πλευράς: ok, refused (άρνηση/τείχος/πρόκληση) ή uncertain. */
export function sideVerdict(s) {
  if (!s) return "uncertain";
  if (s.challenge || s.wall) return "refused";
  if (s.status === 200 || (s.status >= 200 && s.status < 300)) return "ok";
  if (REFUSAL.has(s.status)) return "refused";
  return "uncertain"; // timeout, 5xx χωρίς πρόκληση, 404 κ.λπ.: κρίνεται στον μάρτυρα
}

/** Κρίση ζεύγους κατά το §2 Β του σχεδίου. */
export function classify(honest, chrome) {
  const h = sideVerdict(honest);
  const c = sideVerdict(chrome);
  if (h === "ok") return "honest-ok";
  if (h === "refused" && c === "ok") return "honest-refused";
  if (h === "refused" && c === "refused") return "both-refused";
  return "uncertain";
}

const defaultSleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Τυλίγει το κανονικό αίτημα του στόχου. Κλειστή: καλεί μόνο το `chromeCall`.
 * Ανοιχτή: ΕΝΑ έντιμο αίτημα, παύση, μετά το κανονικό, και καταγράφει το ζεύγος.
 * Το `chromeCall(observe)` πρέπει να καλέσει το `observe` με το ΠΡΩΤΟ status της
 * διαδρομής του (πριν από το retry 503 του fetchPayload).
 */
export async function measuredPrimary({
  target, enabled, chromeCall, record,
  probe = probeOnce, sleep = defaultSleep, gapMs = 1500,
}) {
  if (!enabled) return chromeCall(undefined);
  const url = target.wideUrl ?? target.url;
  const honest = await probe(url, honestHeaders(target.kind), { kind: target.kind });
  await sleep(gapMs);
  let first = null;
  const observe = (o) => {
    if (!first) first = o;
  };
  const t0 = Date.now();
  const base = { source: target.source, kind: target.kind, googlePrimary: !!target.wideUrl, url, at: new Date(t0).toISOString() };
  try {
    const payload = await chromeCall(observe);
    const chrome = {
      status: first?.status ?? 200, bytes: payload.length, items: countItems(target.kind, payload),
      wall: false, challenge: false, server: first?.server ?? null, cfRay: first?.cfRay ?? null,
      ms: Date.now() - t0, error: null,
    };
    record({ ...base, honest, chrome, verdict: classify(honest, chrome) });
    return payload;
  } catch (e) {
    const snippet = String(e?.snippet ?? e?.message ?? e);
    const chrome = {
      status: first?.status ?? (typeof e?.status === "number" ? e.status : null),
      bytes: 0, items: null, wall: /τείχος/.test(snippet),
      challenge: isChallenge(first?.cfMitigated, snippet) || /Just a moment/i.test(snippet),
      server: first?.server ?? null, cfRay: first?.cfRay ?? null,
      ms: Date.now() - t0, error: snippet.slice(0, 160),
    };
    record({ ...base, honest, chrome, verdict: classify(honest, chrome) });
    throw e;
  }
}

export function summarize(entries) {
  const out = { "honest-ok": 0, "honest-refused": 0, "both-refused": 0, uncertain: 0 };
  for (const e of entries) out[e.verdict] = (out[e.verdict] ?? 0) + 1;
  return out;
}
