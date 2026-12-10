// ── ΛΙΓΟΤΕΡΑ ΑΙΤΗΜΑΤΑ ΣΤΗ GOOGLE (χάρτης GO 7918, 10/12/2026, Γραμμή 3) ──────────
//
// ΤΙ ΜΕΤΡΗΘΗΚΕ (plans/ΜΕΤΡΗΣΗ-GOOGLE-NEWS-ΛΩΡΙΔΑ-ΓΡΑΜΜΗ-3-2026-12-10.md, 232 runs
// 3-10/12): στάση 429/503 σε 66% των runs (87% στις 48 ώρες ως 10/12 12:08Z), 31%
// με ΜΗΔΕΝ αναλύσεις, 2.310 αναλύσεις/ημέρα (1.806 στις 48 ώρες). Τρεις πηγές
// (MoneyTourism, OTA VOICE, Makeleio) με ουρά που δεν άδειασε πάνω από 24 ώρες.
//
// ΤΙ ΑΛΛΑΖΕΙ, ΚΑΙ ΜΟΝΟ ΑΥΤΟ:
//  (1) Οι 14 κύριοι στόχοι με <20 αναλύσεις/ημέρα ερωτώνται κάθε 3ο run (ένα
//      τρίτο τους σε κάθε run, με σταθερό κλειδί ανά όνομα), όχι σε κάθε run.
//  (2) Το ταβάνι αναλύσεων πέφτει 200 → 100 (στο relay.yml, όχι εδώ).
//  (3) Πρώτοι στη σειρά οι στόχοι που περιμένουν περισσότερο χωρίς να αδειάσει η
//      ουρά τους (gn-wait.json, στην ίδια κρυφή μνήμη με το gn-links.json). Οι
//      υπόλοιποι κρατούν την κυκλική σειρά του fair-order.mjs.
//
// ⛔ Κανένα νέο αίτημα, καμία άλλη διεύθυνση, UA ή κλειδί, καμία νέα πηγή, καμία
// αλλαγή στη στάση του 3236. Το (3) δεν κάνει αιτήματα: αλλάζει μόνο ποιοι
// μπαίνουν στο πρώτο κύμα.
//
// ΔΙΑΚΟΠΤΕΣ ΕΠΑΝΑΦΟΡΑΣ χωρίς revert: `GN_SPARSE_EVERY=1` (καμία αραίωση),
// `GN_WAIT_PRIORITY=0` (καμία προτεραιότητα), `GN_PRIMARY_RESOLVE_CAP: "200"`.
import { readFileSync, writeFileSync } from "node:fs";

/** Μετρημένο 3-10/12: οι 14 με <20 αναλύσεις/ημέρα (αναλύσεις/ημ. σε παρένθεση). */
export const SPARSE_GN = new Set([
  "Radiomax.gr", // 0,1
  "Axianews", // 2,0
  "BasketNews.gr", // 6,5
  "ΤΥΠΟΣ ΧΑΛΚΙΔΙΚΗΣ", // 7,3
  "Xanthi Times", // 8,3
  "Ανεξάρτητος", // 8,9
  "Agrotypos", // 10,7
  "Δημοκράτης Λέσβου", // 10,7
  "Η Εποχή", // 11,6
  "Forbes Greece", // 13,1
  "ENA News Portal", // 13,3
  "BookPress", // 15,3
  "Karvasaras", // 16,0
  "Thraki.com.gr", // 16,1
]);

/** `GN_SPARSE_EVERY` → ακέραιος ≥ 1· ό,τι άλλο → 3. Το 1 σημαίνει «σε κάθε run». */
export function parseEvery(raw) {
  if (raw === undefined || raw === null || raw === "") return 3;
  const n = Number(raw);
  return Number.isInteger(n) && n >= 1 ? n : 3;
}

function nameKey(s) {
  let h = 0;
  for (const ch of s) h = (h * 31 + ch.codePointAt(0)) >>> 0;
  return h;
}

/**
 * Παραλείπεται αυτός ο στόχος σε αυτό το run; Μόνο για τους αραιούς, και μόνο με
 * γνωστό αριθμό run (χωρίς αριθμό, ή `every` 1, ερωτώνται πάντα, όπως πριν).
 */
export function sparseSkip(source, runNumber, every = 3, sparse = SPARSE_GN) {
  if (!sparse.has(source)) return false;
  if (every <= 1 || !Number.isInteger(runNumber) || runNumber <= 0) return false;
  return (runNumber + nameKey(source)) % every !== 0;
}

/** Η αναμονή ανά στόχο: `{ πηγή: epoch ms από πότε η ουρά της δεν άδειασε }`. */
export function loadWait(path) {
  try {
    const j = JSON.parse(readFileSync(path, "utf8"));
    if (!j || typeof j !== "object" || Array.isArray(j)) return {};
    const out = {};
    for (const [k, v] of Object.entries(j)) if (Number.isFinite(v) && v > 0) out[k] = v;
    return out;
  } catch {
    return {};
  }
}

export function saveWait(path, wait) {
  writeFileSync(path, JSON.stringify(wait));
}

/**
 * Στο τέλος ενός στόχου που ΣΤΑΛΘΗΚΕ: με ουρά (`pending` > 0) κρατά την πρώτη
 * στιγμή αναμονής, χωρίς ουρά τη σβήνει. Στόχος που δεν στάλθηκε δεν αγγίζεται.
 */
export function noteWait(wait, source, pending, nowMs) {
  if (pending > 0) {
    if (!(wait[source] > 0)) wait[source] = nowMs;
  } else delete wait[source];
}

/**
 * Σταθερή ταξινόμηση: πρώτα όσοι περιμένουν, ο παλαιότερος πρώτος· οι υπόλοιποι
 * με τη σειρά που ήρθαν (η κυκλική του fair-order.mjs).
 */
export function prioritize(primaries, wait) {
  return primaries
    .map((t, i) => ({ t, i, w: wait[t.source] > 0 ? wait[t.source] : Infinity }))
    .sort((a, b) => a.w - b.w || a.i - b.i)
    .map((x) => x.t);
}
