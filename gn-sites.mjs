/**
 * Γραμμή 3 · gn_sites (30/11/2026, χάρτης 7224): «ο εκδότης δημοσιεύει ακόμη;»
 * για πηγές που μας αρνούνται, ΧΩΡΙΣ ΚΑΝΕΝΑ αίτημα προς τον εκδότη.
 *
 * Για κάθε host της εισόδου, δύο ερωτήματα Google News, `site:<host> when:1d`
 * και `site:<host> when:2d` (κανόνας 17 του skill υγείας πηγών· ίδια μορφή με
 * το `lib/google-news-query.ts` του κορμού). Μετρά πόσα στοιχεία έχει το
 * Google, πόσα από αυτά ανήκουν πράγματι στον host (`<source url>`), και τη
 * νεότερη και παλαιότερη ημερομηνία. Δεν λύνει συνδέσμους Google, δεν ανοίγει
 * κανένα άρθρο, δεν αγγίζει D1, δεν διαβάζει μυστικά.
 *
 * ΚΑΝΟΝΕΣ:
 * - Αιτήματα ΜΟΝΟ προς https://news.google.com (ελέγχεται πριν από κάθε κλήση,
 *   αλλιώς σφάλμα· δεν ακολουθούνται ανακατευθύνσεις εκτός Google).
 * - Έντιμη ταυτότητα (honest-headers.mjs).
 * - Καμία επανάληψη. Μετά από 429 ή 503 του Google: στάση για όλο το run.
 * - Το πολύ GN_SITES_MAX hosts, δηλαδή ≤ 2 × GN_SITES_MAX αιτήματα.
 *
 * Χρήση (workflow gn-sites.yml): GN_SITES="primesport.gr,thraki.com.gr" node gn-sites.mjs
 */
import { writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { honestHeaders } from "./honest-headers.mjs";

export const GN_SITES_MAX = 12;
/** Στοιχεία του host που γράφονται στο gn-sites.json, ανά ερώτημα. */
export const GN_ITEMS_MAX = 100;
export const GN_SITES_WINDOWS = ["1d", "2d"];
const GOOGLE_ORIGIN = "https://news.google.com";

/** Δέχεται «www.x.gr», «https://x.gr/», «x.gr/path»· γυρνά «x.gr» ή «x.gr/path».
 * Ό,τι δεν μοιάζει με όνομα τομέα απορρίπτεται (το input έρχεται από dispatch). */
export function normalizeHost(raw) {
  const s = String(raw ?? "").trim().toLowerCase();
  if (!s) return null;
  let u;
  try {
    u = new URL(/^https?:\/\//.test(s) ? s : `https://${s}`);
  } catch {
    return null;
  }
  const host = u.hostname.replace(/^www\./, "");
  if (!/^(?:[a-z0-9-]+\.)+[a-z]{2,}$/.test(host)) return null;
  if (host === "google.com" || host.endsWith(".google.com")) return null;
  const path = u.pathname.replace(/\/+$/, "");
  return host + path;
}

export function parseHosts(input) {
  const out = [];
  const rejected = [];
  for (const part of String(input ?? "").split(/[\s,]+/).filter(Boolean)) {
    const h = normalizeHost(part);
    if (h) {
      if (!out.includes(h)) out.push(h);
    } else rejected.push(part.slice(0, 60));
  }
  return { hosts: out.slice(0, GN_SITES_MAX), dropped: out.slice(GN_SITES_MAX), rejected };
}

export function gnSiteWindowUrl(host, window) {
  const q = encodeURIComponent(`site:${host} when:${window}`);
  return `${GOOGLE_ORIGIN}/rss/search?q=${q}&hl=el&gl=GR&ceid=GR:el`;
}

function decode(s) {
  return String(s ?? "")
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/<[^>]+>/g, " ")
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
}

/** Στοιχεία της ροής Google: τίτλος, ημερομηνία, host του `<source url>`. */
export function parseGnItems(xml) {
  const out = [];
  for (const m of String(xml ?? "").matchAll(/<item[\s>][\s\S]*?<\/item>/gi)) {
    const b = m[0];
    const title = decode((b.match(/<title(?:\s[^>]*)?>([\s\S]*?)<\/title>/i) ?? [])[1]);
    const t = Date.parse(decode((b.match(/<pubDate>([\s\S]*?)<\/pubDate>/i) ?? [])[1]));
    const src = (b.match(/<source[^>]*\burl="([^"]+)"/i) ?? [])[1] ?? null;
    let srcHost = null;
    if (src) {
      try {
        srcHost = new URL(decode(src)).hostname.replace(/^www\./, "").toLowerCase();
      } catch {
        srcHost = null;
      }
    }
    out.push({ title, at: Number.isFinite(t) ? t : null, srcHost });
  }
  return out;
}

export function summarize(host, items) {
  const bare = host.split("/")[0];
  const own = items.filter((i) => i.srcHost === bare || (i.srcHost ?? "").endsWith(`.${bare}`));
  const ats = own.map((i) => i.at).filter((t) => t !== null);
  return {
    items: items.length,
    ownItems: own.length,
    newest: ats.length ? new Date(Math.max(...ats)).toISOString() : null,
    oldest: ats.length ? new Date(Math.min(...ats)).toISOString() : null,
    sample: own.slice(0, 3).map((i) => i.title.slice(0, 100)),
    // Χάρτης 7406: όλοι οι τίτλοι, για τη σύγκριση με τη D1 εκτός runner.
    all: own.slice(0, GN_ITEMS_MAX).map((i) => ({
      title: i.title.slice(0, 300),
      at: i.at === null ? null : new Date(i.at).toISOString(),
    })),
  };
}

/** ⛔ Κανένα αίτημα εκτός news.google.com, ούτε από λάθος στο input. */
export function assertGoogle(url) {
  if (new URL(url).origin !== GOOGLE_ORIGIN) throw new Error(`εκτός Google: ${url}`);
}

export function createGnSites({ fetchImpl = fetch, headers = honestHeaders("rss") } = {}) {
  const entries = [];
  let stopped = null;
  let requests = 0;

  async function ask(url) {
    assertGoogle(url);
    requests++;
    return fetchImpl(url, { headers, redirect: "manual", signal: AbortSignal.timeout(20_000) });
  }

  return {
    entries,
    get stopped() {
      return stopped;
    },
    get requests() {
      return requests;
    },
    async run(hosts) {
      for (const host of hosts) {
        const entry = { host };
        for (const w of GN_SITES_WINDOWS) {
          if (stopped) {
            entry[w] = { skipped: `στάση: ${stopped}` };
            continue;
          }
          const url = gnSiteWindowUrl(host, w);
          try {
            const res = await ask(url);
            const body = await res.text().catch(() => "");
            if (res.status === 429 || res.status === 503) {
              stopped = `${res.status} στο ${host} ${w}`;
              entry[w] = { gnStatus: res.status, note: "το Google αρνήθηκε· στάση για όλο το run" };
              continue;
            }
            if (res.status < 200 || res.status >= 300) {
              entry[w] = { gnStatus: res.status };
              continue;
            }
            entry[w] = { gnStatus: res.status, ...summarize(host, parseGnItems(body)) };
          } catch (e) {
            entry[w] = { gnStatus: null, error: String(e?.message ?? e).slice(0, 120) };
          }
        }
        entries.push(entry);
      }
      return entries;
    },
  };
}

function line(e) {
  const f = (w) => {
    const x = e[w] ?? {};
    if (typeof x.ownItems === "number") return `${w}: ${x.ownItems}/${x.items} νεότερο ${x.newest ?? "-"}`;
    return `${w}: ${x.gnStatus ?? x.error ?? x.skipped ?? "-"}`;
  };
  return `${e.host.padEnd(24)} ${f("1d")} · ${f("2d")}`;
}

async function main() {
  const { hosts, dropped, rejected } = parseHosts(process.env.GN_SITES);
  if (rejected.length) console.log(`απορρίφθηκαν (όχι τομέας): ${rejected.join(", ")}`);
  if (dropped.length) console.log(`εκτός ορίου ${GN_SITES_MAX}: ${dropped.join(", ")}`);
  if (!hosts.length) {
    console.log("κανένας host· τίποτα δεν ζητήθηκε");
    process.exitCode = 1;
    return;
  }
  const g = createGnSites();
  await g.run(hosts);
  for (const e of g.entries) console.log(line(e));
  console.log(`αιτήματα προς news.google.com: ${g.requests} · στάση: ${g.stopped ?? "καμία"}`);
  writeFileSync(
    "gn-sites.json",
    JSON.stringify({ at: new Date().toISOString(), requests: g.requests, stopped: g.stopped, entries: g.entries }, null, 1),
  );
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  await main();
}
