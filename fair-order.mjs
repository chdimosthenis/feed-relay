// ── ΔΙΚΑΙΟΣΥΝΗ ΣΤΗ ΣΕΙΡΑ ΤΩΝ ΚΥΡΙΩΝ ΣΤΟΧΩΝ GOOGLE NEWS (χάρτης 7290, 30/11/2026) ──
//
// ΤΟ ΣΥΜΠΤΩΜΑ: το ταβάνι αναλύσεων (`GN_PRIMARY_RESOLVE_CAP`, 200 ανά run) είναι
// κοινό για όλους τους κύριους στόχους, και ως τώρα το έτρωγαν με τη σειρά του
// `targets.json`. Όποιος ήταν στο τέλος έμενε χωρίς ανάλυση σε κάθε run που
// γέμιζε το ταβάνι ή που η Google σταματούσε νωρίς (9 στάσεις σε 24 runs).
// Μετρημένο 30/11: η WomenOnly (θέση 52/55) δεν πήρε καμία ανάλυση από 06:01Z
// ως 09:08Z (ουρά 1→4→6→11→12, και η πρώτη φορά «πάνω από το ταβάνι» ήταν ΠΡΙΝ
// από τους 7 νέους στόχους)· Primesport, Thraki.com.gr, Xanthi Times (41, 51,
// 54/55) 0/25 σε δύο runs.
//
// Η ΘΕΡΑΠΕΙΑ, ΧΩΡΙΣ ΚΑΝΕΝΑ ΕΠΙΠΛΕΟΝ ΑΙΤΗΜΑ: ίδιο ταβάνι, ίδια στάση στο 429/503.
//  (1) Μερίδιο ανά πηγή (`GN_PRIMARY_SHARE`, προεπιλογή 8): καμία πηγή δεν παίρνει
//      πάνω από 8 αναλύσεις σε ένα run, άρα σε run χωρίς στάση εξυπηρετούνται
//      τουλάχιστον ⌊200/8⌋ = 25 πηγές με ουρά, όχι οι 8 πρώτες.
//  (2) Περιστροφή: η σειρά ΜΟΝΟ των κύριων στόχων Google μετατοπίζεται σε κάθε run
//      κατά `ROTATE_STRIDE` θέσεις, με βάση το `GITHUB_RUN_NUMBER`. Οι υπόλοιποι
//      στόχοι κρατούν τις θέσεις τους. Ντετερμινιστικό: ίδιος αριθμός run, ίδια
//      σειρά· καμία νέα κατάσταση (ο αριθμός run τον δίνει το GitHub).
//
// ⛔ Η ΕΓΓΥΗΣΗ (μετριέται στο fair-order.test.mjs): με βήμα 23 ≤ 25 τα παράθυρα των
// 25 πρώτων σε διαδοχικά runs ακουμπούν μεταξύ τους, άρα σε ΟΠΟΙΑ 3 διαδοχικά runs
// χωρίς στάση κάθε κύριος στόχος με ουρά (ως 55 στόχους) παίρνει τουλάχιστον μία
// ανάλυση. Σε run με στάση δεν εγγυάται τίποτα κανείς (κανένα αίτημα μετά την
// άρνηση), αλλά η αφετηρία έχει πια μετακινηθεί στο επόμενο.
//
// Επαναφορά χωρίς κώδικα: `GN_PRIMARY_SHARE` μεγάλο και `GN_ROTATE=0` δίνουν
// ακριβώς την παλιά συμπεριφορά.

export const DEFAULT_SHARE = 8;
export const ROTATE_STRIDE = 23;

const isPrimary = (t) => /^https:\/\/news\.google\.com\//.test(t.url ?? "");

/**
 * Γυρίζει νέο πίνακα: οι θέσεις των μη κύριων μένουν ίδιες, και οι κύριοι
 * στόχοι Google μπαίνουν στις δικές τους θέσεις μετατοπισμένοι κατά
 * `(runNumber · stride) mod P`. Με runNumber 0 (ή μη αριθμό) η σειρά δεν αλλάζει.
 */
export function fairOrder(targets, runNumber, stride = ROTATE_STRIDE) {
  const slots = [];
  const primaries = [];
  targets.forEach((t, i) => {
    if (isPrimary(t)) {
      slots.push(i);
      primaries.push(t);
    }
  });
  const n = primaries.length;
  const r = Number.isInteger(runNumber) && runNumber > 0 ? runNumber : 0;
  if (n === 0 || r === 0) return [...targets];
  const off = (((r * stride) % n) + n) % n;
  const out = [...targets];
  slots.forEach((slot, k) => {
    out[slot] = primaries[(k + off) % n];
  });
  return out;
}

/** Τιμή περιβάλλοντος → μερίδιο: ακέραιος ≥ 1, αλλιώς η προεπιλογή. */
export function shareFrom(raw) {
  const v = Number(raw);
  return Number.isInteger(v) && v >= 1 ? v : DEFAULT_SHARE;
}
