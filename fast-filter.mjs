import { isGoogleNewsPrimary } from "./link-memo.mjs";

/**
 * Which targets a run relays. relay.yml runs them all; relay-fast.yml sets
 * RELAY_ONLY to a short comma-separated list of source names and relays just
 * those, every ~14 minutes, because a publisher feed keeps only its newest ~10
 * items and the full relay (~47 min) loses the rest of a high-rate source.
 *
 * Unknown names are an ERROR, not a silent skip: a renamed source would
 * otherwise leave the fast job green and empty, which is exactly the shape of
 * failure a fast lane must not have.
 *
 * Ζ5 (29/11/2026, χάρτης 7079): σε fast run ένας κύριος στόχος Google News
 * (url στο news.google.com) ΑΓΝΟΕΙΤΑΙ: κανένα αίτημα, κανένα σφάλμα, ούτε
 * «άγνωστος». Η λωρίδα δεν έχει μνήμη συνδέσμων και ταβάνι ανάλυσης 0, άρα
 * κάθε νέο του θα έμενε με μόνιμη διεύθυνση Google (13:01Z-14:43Z, Seleo,
 * Thesstoday, OTA VOICE). Τον φέρνει το πλήρες run, που έχει τη μνήμη.
 * Επιστρέφεται στο `skippedGoogle` για να το γράψει το log.
 */
export function selectTargets(all, onlyCsv) {
  const only = String(onlyCsv ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  if (only.length === 0) return { fast: false, targets: [...all], unknown: [], skippedGoogle: [] };
  const known = new Set(all.map((t) => t.source));
  const unknown = only.filter((n) => !known.has(n));
  const want = new Set(only);
  const picked = all.filter((t) => want.has(t.source));
  const skippedGoogle = picked.filter(isGoogleNewsPrimary).map((t) => t.source);
  const targets = picked.filter((t) => !isGoogleNewsPrimary(t));
  return { fast: true, targets, unknown, skippedGoogle };
}
