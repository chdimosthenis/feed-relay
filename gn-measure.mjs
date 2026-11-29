/**
 * Ζ5 · measure_gn: «το Google News δίνει το σύνολο των άρθρων;» (ερώτηση του
 * ΧΕΙΡΙΣΤΗ 29/11, κανάλι 7034-7035).
 *
 * Σε run με `measure_gn=true`, για τις πρώτες ≈20 πηγές που ήρθαν ΚΑΤΕΥΘΕΙΑΝ από
 * τον εκδότη (ροή rss, όχι εφεδρική, όχι κύριος στόχος Google), ΕΝΑ ερώτημα
 * Google News `site:<τομέας> when:1d` με την έντιμη ταυτότητα. Συγκρίνει τους
 * τίτλους 24 ωρών της ροής του εκδότη (που ήδη κατέβηκε για τη συλλογή, ΚΑΝΕΝΑ
 * επιπλέον αίτημα προς εκδότη) με του Google: πόσοι υπάρχουν, με τι
 * καθυστέρηση, και το μήκος της περίληψης.
 *
 * ΚΑΝΟΝΕΣ: αιτήματα ΜΟΝΟ προς news.google.com· ΕΝΑ ανά πηγή· καμία επανάληψη·
 * μετά από 429/503 του Google σταματά για όλο το run. Δεν αγγίζει ποτέ τη
 * συλλογή: ό,τι κι αν συμβεί εδώ, το φορτίο του εκδότη φεύγει όπως ήρθε.
 *
 * ⚠ ΟΡΙΟ ΤΗΣ ΜΕΤΡΗΣΗΣ: η ροή ενός εκδότη κρατά συνήθως τα 10-20 νεότερα, άρα
 * για εκδότη με πολλά άρθρα την ημέρα το «24 ωρών» είναι μόνο ό,τι χωρά στη ροή.
 * Το `publisherSpanHours` λέει πόσες ώρες καλύπτει η ροή.
 */
import { writeFileSync } from "node:fs";

export const GN_MEASURE_MAX = 20;
const DAY_MS = 24 * 3600 * 1000;

export function gnMeasureEnabled(env, fast) {
  if (fast) return false;
  const v = String(env?.RELAY_MEASURE_GN ?? "").trim().toLowerCase();
  return v === "1" || v === "true";
}

/** Το ερώτημα της ημέρας για τον ιστότοπο ενός εκδότη (τομέας + μονοπάτι). */
export function gnSiteQueryUrl(referer) {
  const u = new URL(referer);
  const host = u.hostname.replace(/^www\./, "") + u.pathname.replace(/\/+$/, "");
  const q = encodeURIComponent(`site:${host} when:1d`);
  return `https://news.google.com/rss/search?q=${q}&hl=el&gl=GR&ceid=GR:el`;
}

function decode(s) {
  return String(s ?? "")
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
}

function tag(block, name) {
  const m = block.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, "i"));
  return m ? m[1] : "";
}

export function parseItems(xml) {
  const out = [];
  for (const m of String(xml ?? "").matchAll(/<item[\s>][\s\S]*?<\/item>/gi)) {
    const b = m[0];
    const t = Date.parse(decode(tag(b, "pubDate")));
    out.push({
      title: decode(tag(b, "title")),
      at: Number.isFinite(t) ? t : null,
      descLen: decode(tag(b, "description")).length,
    });
  }
  return out;
}

/** Τίτλος για σύγκριση: χωρίς τόνους, πεζά, μόνο γράμματα/ψηφία. Ο τίτλος του
 * Google έχει στο τέλος « - <όνομα εκδότη>», που κόβεται. */
export function normTitle(s, { google = false } = {}) {
  let x = decode(s);
  if (google) x = x.replace(/\s+-\s+[^-]+$/, "");
  return x
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

function median(a) {
  if (a.length === 0) return null;
  const s = [...a].sort((x, y) => x - y);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2);
}

export function compare(pubItems, gnItems, now) {
  const recent = pubItems.filter((i) => i.at !== null && now - i.at <= DAY_MS && i.title);
  const gnByTitle = new Map(gnItems.map((g) => [normTitle(g.title, { google: true }), g]));
  const delays = [];
  const missing = [];
  let matched = 0;
  for (const p of recent) {
    const g = gnByTitle.get(normTitle(p.title));
    if (g) {
      matched++;
      if (g.at !== null) delays.push(Math.round((g.at - p.at) / 60000));
    } else if (missing.length < 5) {
      missing.push(p.title.slice(0, 120));
    }
  }
  const ats = pubItems.map((i) => i.at).filter((t) => t !== null);
  return {
    publisherItems: pubItems.length,
    publisherSpanHours:
      ats.length > 1 ? Math.round((Math.max(...ats) - Math.min(...ats)) / 360000) / 10 : null,
    publisher24h: recent.length,
    gnItems: gnItems.length,
    matched,
    delayMinutesMedian: median(delays),
    publisherDescMedian: median(recent.map((i) => i.descLen)),
    gnDescMedian: median(gnItems.map((i) => i.descLen)),
    missingSample: missing,
  };
}

export function createGnMeasure({ headers, fetchImpl = fetch, now = () => Date.now(), max = GN_MEASURE_MAX }) {
  const entries = [];
  let claimed = 0;
  let stopped = null;
  return {
    entries,
    get stopped() {
      return stopped;
    },
    async consider(t, payload) {
      if (t.kind !== "rss" || claimed >= max || stopped) return;
      claimed++;
      const url = gnSiteQueryUrl(t.referer);
      const base = { source: t.source, url };
      try {
        const res = await fetchImpl(url, {
          headers,
          redirect: "follow",
          signal: AbortSignal.timeout(20_000),
        });
        const body = await res.text().catch(() => "");
        if (res.status === 429 || res.status === 503) {
          stopped = `${res.status} στο ${t.source}`;
          entries.push({ ...base, gnStatus: res.status, note: "το Google αρνήθηκε· στάση για όλο το run" });
          return;
        }
        if (!res.ok) {
          entries.push({ ...base, gnStatus: res.status });
          return;
        }
        entries.push({ ...base, gnStatus: res.status, ...compare(parseItems(payload), parseItems(body), now()) });
      } catch (e) {
        entries.push({ ...base, gnStatus: null, error: String(e?.message ?? e).slice(0, 120) });
      }
    },
    summary() {
      const ok = entries.filter((e) => typeof e.matched === "number");
      const p24 = ok.reduce((s, e) => s + e.publisher24h, 0);
      const m = ok.reduce((s, e) => s + e.matched, 0);
      return {
        sources: entries.length,
        compared: ok.length,
        publisher24h: p24,
        matched: m,
        coveragePct: p24 ? Math.round((1000 * m) / p24) / 10 : null,
        delayMinutesMedianOfMedians: median(
          ok.map((e) => e.delayMinutesMedian).filter((x) => x !== null),
        ),
        stopped,
      };
    },
    write(path) {
      writeFileSync(
        path,
        JSON.stringify({ at: new Date().toISOString(), summary: this.summary(), entries }, null, 1),
      );
    },
  };
}
