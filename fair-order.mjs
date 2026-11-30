// ── ΔΙΚΑΙΟΣΥΝΗ ΣΤΗΝ ΑΝΑΛΥΣΗ ΤΩΝ ΚΥΡΙΩΝ ΣΤΟΧΩΝ GOOGLE NEWS (χάρτης 7290/7293, 30/11/2026) ──
//
// ΤΟ ΣΥΜΠΤΩΜΑ: το ταβάνι αναλύσεων (`GN_PRIMARY_RESOLVE_CAP`, 200 ανά run) είναι
// κοινό για όλους τους κύριους στόχους, και ως τώρα το έτρωγαν με τη σειρά του
// `targets.json`, ο καθένας όλη του την ουρά. Όποιος ήταν στο τέλος έμενε χωρίς
// ανάλυση σε κάθε run που γέμιζε το ταβάνι ή που η Google σταματούσε νωρίς (9
// στάσεις σε 24 runs). Μετρημένο 30/11: η WomenOnly (θέση 52/55) καμία ανάλυση
// 06:01Z→09:08Z· Primesport, Thraki.com.gr, Xanthi Times (41, 51, 54/55) 0/25
// σε δύο runs.
//
// Η ΘΕΡΑΠΕΙΑ (link-memo.mjs `resolveFair`, relay.mjs `relayPrimaries`): πρώτα
// φέρνονται όλες οι ροές των κύριων, μετά οι αναλύσεις μοιράζονται ΚΥΚΛΙΚΑ, μία
// από κάθε πηγή με ουρά ανά γύρο, ώσπου να τελειώσει το ταβάνι, να αρνηθεί το
// Google ή να αδειάσουν οι ουρές. Ίδιο ταβάνι, ίδια στάση, κανένα επιπλέον
// αίτημα, και ΚΑΜΙΑ χαμένη χωρητικότητα: αν η ζήτηση χωρά στο ταβάνι αναλύονται
// όλα (όπως πριν), αλλιώς κάθε πηγή παίρνει όσο οι άλλες (max-min).
//
// Η ΠΕΡΙΣΤΡΟΦΗ (εδώ): η αφετηρία του κύκλου μετατοπίζεται σε κάθε run κατά
// `ROTATE_STRIDE` θέσεις, με βάση το `GITHUB_RUN_NUMBER`, ώστε σε runs με στάση
// της Google να μην είναι πάντα οι ίδιοι πρώτοι. Ντετερμινιστικό, καμία νέα
// κατάσταση. Οι στόχοι εκδότη κρατούν τις θέσεις τους.
//
// Επαναφορά της περιστροφής χωρίς κώδικα: `GN_ROTATE=0`.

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

/** `fn` σε κάθε στοιχείο, το πολύ `n` ταυτόχρονα· γυρίζει τα αποτελέσματα στη σειρά. */
export async function runPool(items, n, fn) {
  const out = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(n, items.length) }, async () => {
      for (;;) {
        const i = next++;
        if (i >= items.length) return;
        out[i] = await fn(items[i], i);
      }
    }),
  );
  return out;
}
