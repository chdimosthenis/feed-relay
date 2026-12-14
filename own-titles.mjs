/**
 * ΑΡΘΡΑ ΠΟΥ ΕΧΟΥΜΕ ΗΔΗ ΑΠΟ ΤΗ ΡΟΗ ΤΟΥ ΕΚΔΟΤΗ (χάρτης 8087, 14/12/2026).
 *
 * Η μνήμη συνδέσμων ξέρει μόνο συνδέσμους Google. Όταν ο εκδότης ανοίγει και στέλνει τη ροή του, η
 * μνήμη δεν το μαθαίνει, και η επόμενη εφεδρική ξαναλύνει τα ίδια άρθρα. Μετρημένο 11-14/12 στη
 * BusinessNews: 15 από τα 25 που βλέπει κάθε εφεδρική είχαν μπει από τη δική της ροή, 7 από
 * προηγούμενη εφεδρική, 2,5 ήταν νέα.
 *
 * Κρατιέται αποτύπωμα τίτλου και ώρα δημοσίευσης, 72 ώρες. ΚΑΙ ΤΑ ΔΥΟ πρέπει να ταιριάζουν: ο ίδιος
 * τίτλος μπορεί να είναι καθημερινή στήλη («Το πρωτοσέλιδο»), άλλη κάθε μέρα. Μετρημένη διαφορά ώρας
 * Google και εκδότη: ως 4 λεπτά σε 55 ζεύγη. Σε αμφιβολία αναλύεται, όπως πριν.
 *
 * ⛔ ΜΟΝΟ ΤΑ 25 ΝΕΟΤΕΡΑ της ροής: τόσα κρατά ο Worker, τα πιο κάτω δεν έχουν μπει.
 * ⛔ ΔΗΜΟΣΙΟ αποθετήριο: τίτλοι ποτέ στο log, στην κρυφή μνήμη μόνο αποτυπώματα.
 */
import { createHash } from "node:crypto";

export const OWN_TTL_MS = 72 * 3_600_000;
export const OWN_WINDOW = 25;
export const OWN_MAX_DIFF_MS = 30 * 60_000;
/** Κάτω από τόσα γράμματα ο τίτλος δεν ξεχωρίζει άρθρο. */
const MIN_LENGTH = 15;

const ITEM = /<item\b[\s\S]*?<\/item>/gi;
const URL_BLOCK = /<url>[\s\S]*?<\/url>/gi;
const tag = (b, t) => (b.match(new RegExp(`<${t}>\\s*(?:<!\\[CDATA\\[)?([\\s\\S]*?)(?:\\]\\]>)?\\s*</${t}>`, "i")) ?? [])[1] ?? "";
const NAMED = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
const decode = (s) =>
  s
    .replace(/&#x([0-9a-f]+);/gi, (m, n) => (parseInt(n, 16) <= 0x10ffff ? String.fromCodePoint(parseInt(n, 16)) : m))
    .replace(/&#(\d+);/g, (m, n) => (Number(n) <= 0x10ffff ? String.fromCodePoint(Number(n)) : m))
    .replace(/&([a-z]+);/gi, (m, n) => NAMED[n.toLowerCase()] ?? " ");

/** Πεζά, χωρίς τόνους και στίξη: η Google αλλάζει εισαγωγικά και κενά, όχι λέξεις. */
export const normTitle = (t) =>
  decode(decode(String(t ?? "")))
    .normalize("NFKC")
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/ς/g, "σ")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
/** Ο τίτλος της Google έχει στο τέλος « - Εκδότης». */
const bareGoogle = (t) => decode(String(t ?? "")).replace(/\s+-\s+[^-]*$/, "");
const print = (n) => (n.length < MIN_LENGTH ? null : createHash("sha1").update(n).digest("base64url").slice(0, 12));

/** Μετά από επιτυχημένη αποστολή ροής εκδότη (rss ή χάρτης ειδήσεων). */
export function rememberOwn(memo, source, kind, xml) {
  const blocks = kind === "rss" ? xml.match(ITEM) : kind === "sitemap" ? xml.match(URL_BLOCK) : null;
  const items = (blocks ?? [])
    .map((b) => (kind === "rss" ? [tag(b, "title"), tag(b, "pubDate")] : [tag(b, "news:title"), tag(b, "news:publication_date")]))
    .map(([t, d]) => ({ k: print(normTitle(t)), at: Date.parse(d) }))
    .filter((x) => Number.isFinite(x.at))
    .sort((a, b) => b.at - a.at)
    .slice(0, OWN_WINDOW);
  const e = ((memo.own ??= {})[source] ??= {});
  for (const x of items) if (x.k) e[x.k] = Math.round(x.at / 60_000);
}

/** Ίδιος τίτλος ΚΑΙ ίδια ώρα (±30′) με κάτι που έστειλε η ίδια πηγή από τη ροή της. */
export function isOwn(memo, source, googleTitle, at) {
  if (!memo.own || !Object.hasOwn(memo.own, source) || !Number.isFinite(at)) return false;
  const k = print(normTitle(bareGoogle(googleTitle)));
  const m = k && Object.hasOwn(memo.own[source], k) ? memo.own[source][k] : null;
  return m !== null && Math.abs(at - m * 60_000) <= OWN_MAX_DIFF_MS;
}

/** Βγάζει από φορτίο Google ό,τι έχουμε από τη ροή του εκδότη: ούτε ανάλυση ούτε αναμονή. */
export function dropOwn(memo, source, xml) {
  let own = 0;
  const out = xml.replace(ITEM, (b) => {
    if (!isOwn(memo, source, tag(b, "title"), Date.parse(tag(b, "pubDate")))) return b;
    own++;
    return "";
  });
  return { xml: out, own };
}

/** Το ίδιο για την ουρά (gn-dropped.mjs), και για όσα περιμένουν ακόμη μέσα στο παράθυρο. */
export function purgeOwn(memo, record) {
  let n = 0;
  for (const part of [record.pending, record.dropped])
    for (const [source, e] of Object.entries(part))
      for (const [k, d] of Object.entries(e))
        if (isOwn(memo, source, d.title, d.pub ?? NaN)) {
          delete e[k];
          n++;
        }
  return n;
}

export function pruneOwn(memo, nowMs) {
  for (const [s, e] of Object.entries(memo.own ?? {})) {
    for (const [k, m] of Object.entries(e)) if (nowMs - m * 60_000 > OWN_TTL_MS) delete e[k];
    if (Object.keys(e).length === 0) delete memo.own[s];
  }
}
