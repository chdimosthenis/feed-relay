// ── ΚΥΜΑΤΑ ΤΩΝ ΚΥΡΙΩΝ ΣΤΟΧΩΝ GOOGLE NEWS (Ζ5, 30/11/2026, χάρτης 7405/7406) ─────
//
// ΤΙ ΜΕΤΡΗΘΗΚΕ. Από το e822607 (09:54Z) ως 21:34Z, 7 από 16 runs έδωσαν
// «αναλύσεις 0/200 · στάση 429/503: ΝΑΙ» χωρίς ΚΑΜΙΑ κλήση ανάλυσης (κανάλι 7403).
// Η relayPrimaries έκανε πρώτα τα ερωτήματα Google ΚΑΙ ΤΩΝ 55 κύριων μαζί
// (CONCURRENCY 6, ≈55-110 αιτήματα σε δευτερόλεπτα) και μετά τις αναλύσεις· ένα
// 429 στο 50ό ερώτημα ακύρωνε και τις αναλύσεις των 49 που είχαν ήδη έρθει. Οι
// WomenOnly, Primesport, Thraki.com.gr, Xanthi Times έμειναν 4 συνεχόμενα runs
// χωρίς γραμμή εκδότη (15:21-17:41Z).
//
// ΤΙ ΑΛΛΑΖΕΙ. Οι κύριοι, με την κυκλική σειρά τους (fair-order.mjs), χωρίζονται σε
// Κ κύματα. Κάθε κύμα κάνει ΟΛΟ τον κύκλο (ερώτημα → D1 → ανάλυση → POST) με
// μερίδιο ταβανιού ceil(υπόλοιπο / κύματα που μένουν), ώστε ό,τι δεν
// χρησιμοποιηθεί περνά στο επόμενο. Ανάμεσα στα κύματα παύση.
//
// ⛔ Η ΣΤΑΣΗ ΤΟΥ 3236 ΜΕΝΕΙ ΙΔΙΑ: μετά την πρώτη άρνηση κανένα νέο αίτημα στο
// Google. Τα κύματα που δεν έτρεξαν ΔΕΝ στέλνονται σε αυτό το run (το φορτίο τους
// θα ήταν μόνο στοιχεία Google σε αναμονή, Ε1). Η κυκλική αφετηρία τα φέρνει
// πρώτα σε επόμενο run.
//
// ΔΙΑΚΟΠΤΗΣ: `GN_WAVES=1` = ακριβώς η παλιά σειρά (ένα κύμα, όλο το ταβάνι, καμία
// παύση). Τιμή που δεν διαβάζεται ως ακέραιος ≥ 1 δίνει 1, την παλιά συμπεριφορά.

export const DEFAULT_WAVES = 4;
export const DEFAULT_PAUSE_MS = 20_000;

/** `GN_WAVES` → ακέραιος ≥ 1· ό,τι άλλο → 1 (η σημερινή σειρά, η ασφαλής). */
export function parseWaves(raw) {
  if (raw === undefined || raw === null || raw === "") return DEFAULT_WAVES;
  const n = Number(raw);
  return Number.isInteger(n) && n >= 1 ? n : 1;
}

/** `GN_WAVE_PAUSE_MS` → ακέραιος ≥ 0· ό,τι άλλο → η προεπιλογή. */
export function parsePause(raw) {
  if (raw === undefined || raw === null || raw === "") return DEFAULT_PAUSE_MS;
  const n = Number(raw);
  return Number.isInteger(n) && n >= 0 ? n : DEFAULT_PAUSE_MS;
}

/** Συνεχόμενα κομμάτια με τη σειρά που ήρθαν· κανένα άδειο κύμα. */
export function splitWaves(items, k) {
  const n = Math.max(1, Math.min(k, items.length || 1));
  const size = Math.ceil(items.length / n);
  const out = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out.length ? out : [[]];
}

/** Το μερίδιο ταβανιού του κύματος: ό,τι μένει, μοιρασμένο στα κύματα που μένουν. */
export function waveShare(budget, wavesLeft) {
  return wavesLeft <= 1 ? budget : Math.ceil(budget / wavesLeft);
}

/**
 * Τρέχει τα κύματα. `runWave(targets, k)` κάνει όλο τον κύκλο ενός κύματος και
 * ξοδεύει από το `ctx.budget` (όπως η resolveFair). `sleep(ms)` και `log(line)`
 * ενέσιμα. Γυρίζει τι έτρεξε και τι παραλείφθηκε μετά τη στάση.
 */
export async function runWaves({ targets, waves, ctx, pauseMs, runWave, sleep, log = () => {} }) {
  const parts = splitWaves(targets, waves);
  const K = parts.length;
  const report = { waves: K, ran: 0, skipped: [], perWave: [] };
  for (let k = 0; k < K; k++) {
    const part = parts[k];
    if (ctx.refused) {
      report.skipped.push(...part);
      report.perWave.push({ k: k + 1, targets: part.length, skipped: true, calls: 0 });
      log(`κύμα ${k + 1}/${K}: ΠΑΡΑΛΕΙΦΘΗΚΕ μετά τη στάση (${part.length} στόχοι)`);
      continue;
    }
    const total = ctx.budget;
    const share = waveShare(total, K - k);
    const calls0 = ctx.calls;
    ctx.budget = share;
    try {
      await runWave(part, k + 1);
    } finally {
      const used = share - ctx.budget;
      ctx.budget = total - used;
    }
    report.ran++;
    const w = { k: k + 1, targets: part.length, skipped: false, share, calls: ctx.calls - calls0, refused: ctx.refused };
    report.perWave.push(w);
    log(
      `κύμα ${w.k}/${K}: στόχοι ${w.targets} · αναλύσεις ${w.calls}/${share} · στάση ${ctx.refused ? `ΝΑΙ ${ctx.refusedAt ?? ""}Z` : "όχι"}`,
    );
    if (k < K - 1 && !ctx.refused && pauseMs > 0) await sleep(pauseMs);
  }
  return report;
}
