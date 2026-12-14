// ── ΤΙ ΒΓΗΚΕ ΑΠΟ ΤΟ ΠΑΡΑΘΥΡΟ ΧΩΡΙΣ ΑΝΑΛΥΣΗ (χάρτης GO 12/12/2026, Γραμμή 3) ─────────
//
// Τα logs γράφουν μόνο πλήθη και η μνήμη συνδέσμων μόνο όσα αναλύθηκαν (κλειδί sha1),
// άρα για όσα βγήκαν από τα 25 νεότερα χωρίς ανάλυση δεν ήξερε κανείς ΠΟΙΑ ήταν. Εδώ
// κρατιούνται τίτλος και σύνδεσμος, στο gn-dropped.json (δική του κρυφή μνήμη).
//
// ⛔ ΜΗΔΕΝ ΝΕΑ ΑΙΤΗΜΑΤΑ: διαβάζει μόνο τη ροή που ήδη ήρθε. ⛔ ΤΟ ΑΠΟΘΕΤΗΡΙΟ ΕΙΝΑΙ
// ΔΗΜΟΣΙΟ: τίτλοι και σύνδεσμοι ΔΕΝ τυπώνονται ποτέ στο log, μόνο πλήθη.
import { readFileSync, writeFileSync } from "node:fs";
import { RESOLVE_WINDOW, memoKey, primaryItems } from "./link-memo.mjs";
import { isNotArticleTitle } from "./not-articles.mjs";

export const DROPPED_TTL_MS = 14 * 86_400_000;
export const DROPPED_MAX_PER_SOURCE = 200;

const empty = () => ({ v: 1, pending: {}, dropped: {} });

export function loadDropped(path) {
  try {
    const s = JSON.parse(readFileSync(path, "utf8"));
    if (s?.v === 1 && s.pending && s.dropped) {
      // Χάρτης 8083: ό,τι ο κανόνας τίτλου λέει πια «όχι άρθρο» φεύγει από την ουρά, ώστε να μην
      // ξοδέψει ανάλυση από το περίσσευμα. Ισχύει και για όσα γράφτηκαν πριν από τον κανόνα.
      for (const [source, e] of Object.entries(s.dropped))
        for (const [k, d] of Object.entries(e)) if (isNotArticleTitle(source, d.title ?? "")) delete e[k];
      return s;
    }
  } catch {
    // πρώτη φορά ή χαλασμένο αρχείο
  }
  return empty();
}

/** Τίτλοι ανά σύνδεσμο, από το ίδιο σώμα. */
function titlesByLink(xml) {
  const out = new Map();
  for (const b of xml.match(/<item\b[\s\S]*?<\/item>/gi) ?? []) {
    const l = b.match(/<link>\s*([\s\S]*?)\s*<\/link>/i);
    const t = b.match(/<title>\s*([\s\S]*?)\s*<\/title>/i);
    if (l) out.set(l[1], t ? t[1].slice(0, 300) : "");
  }
  return out;
}

/**
 * Μετά το finalizePrimary μιας πηγής. `xml` = η ροή ΟΠΩΣ ΗΡΘΕ, `entries` = η μνήμη
 * συνδέσμων της. Ό,τι περίμενε και δεν είναι πια στο παράθυρο ούτε αποφασίστηκε
 * περνά στα `dropped`· αν ξαναφανεί ή αναλυθεί, βγαίνει από εκεί.
 */
export function noteSource(state, source, xml, entries, nowMs) {
  const titles = titlesByLink(xml);
  const pending = (state.pending[source] ??= {});
  const dropped = (state.dropped[source] ??= {});
  const inWindow = new Set();
  for (const it of primaryItems(xml).slice(0, RESOLVE_WINDOW)) {
    const k = memoKey(it.link);
    inWindow.add(k);
    delete dropped[k];
    if (entries[k]) delete pending[k];
    else
      pending[k] ??= {
        title: titles.get(it.link) ?? "",
        link: it.link,
        pub: Number.isFinite(it.t) ? it.t : null,
        since: nowMs,
      };
  }
  for (const [k, p] of Object.entries(pending)) {
    if (inWindow.has(k)) continue;
    if (!entries[k] && !isNotArticleTitle(source, p.title)) dropped[k] = { ...p, at: nowMs };
    delete pending[k];
  }
}

/** Κόβει ό,τι πέρασε τις 14 ημέρες και κρατά ως 200 ανά πηγή· γυρίζει πλήθη για το log. */
export function saveDropped(path, state, nowMs) {
  let pending = 0;
  let dropped = 0;
  let new24h = 0;
  for (const [s, e] of Object.entries(state.dropped)) {
    const kept = Object.entries(e)
      .filter(([, d]) => nowMs - d.at < DROPPED_TTL_MS)
      .sort((a, b) => b[1].at - a[1].at)
      .slice(0, DROPPED_MAX_PER_SOURCE);
    state.dropped[s] = Object.fromEntries(kept);
    dropped += kept.length;
    new24h += kept.filter(([, d]) => nowMs - d.at < 86_400_000).length;
  }
  for (const e of Object.values(state.pending)) pending += Object.keys(e).length;
  writeFileSync(path, JSON.stringify(state));
  return { pending, dropped, new24h };
}
