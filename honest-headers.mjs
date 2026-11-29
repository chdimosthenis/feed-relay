/**
 * Ζ5 (29/11/2026): Η ΜΙΑ ΤΑΥΤΟΤΗΤΑ ΤΟΥ ΑΝΑΜΕΤΑΔΟΤΗ, ΕΝΤΙΜΗ.
 *
 * Απόφαση ΧΕΙΡΙΣΤΗ 29/11 (κανάλι 7034): το έντιμο όνομα σε όλο τον αναμεταδότη,
 * όπως η ζωντανή συλλογή από το Β1 της 12/11 (`lib/lane-request.ts` του κορμού).
 * Ο αναμεταδότης ΛΕΕΙ ποιος είναι και ΔΕΝ προσποιείται browser:
 *   - ΕΝΑ User-Agent, το ίδιο string με το HONEST_UA του κορμού (τεστ το πινώνει)·
 *   - ΚΑΝΕΝΑ Referer, καμία κεφαλίδα Sec-* / Upgrade-* που μιμείται browser·
 *   - όποιος εκδότης αρνηθεί ΣΗΜΕΙΩΝΕΤΑΙ και παγώνει, δεν ξαναμεταμφιέζεται
 *     (ούτε με άλλο UA, ούτε με Referer, ούτε με άλλη διεύθυνση).
 *
 * Μετρημένο πριν από την αλλαγή, δύο ζεύγη μέσα στο πραγματικό run (feed-relay
 * runs 46255187913, 46257128041): χάνεται ΜΟΝΟ το gov.cy (παγωμένο), κερδίζεται
 * η Patrida TV (το Cloudflare της κόβει τον μεταμφιεσμένο browser και αφήνει το
 * δηλωμένο εργαλείο). Το Google News δέχτηκε την έντιμη 22/22 στα ερωτήματα RSS.
 *
 * ⛔ ΑΥΤΟ ΕΙΝΑΙ ΤΟ ΜΟΝΟ ΣΗΜΕΙΟ. Τα relay.mjs, resolve-google.mjs, gapfill.mjs,
 * wp-history.mjs και gn-measure.mjs το εισάγουν· το probe.yml γράφει το ίδιο
 * string. Το honest-headers.test.mjs αποτυγχάνει αν ξαναεμφανιστεί
 * μεταμφίεση browser ή κεφαλίδα Referer σε οποιοδήποτε από αυτά.
 */

/** ΙΔΙΟ string με το HONEST_UA του `lib/lane-request.ts` στον κορμό. */
export const HONEST_UA = "tokastoraki-fetcher/1.0 (+https://tokastoraki.gr)";

export const ACCEPT_LANGUAGE = "el-GR,el;q=0.9,en;q=0.8";

const ACCEPT = {
  wpjson: "application/json, text/plain, */*",
  html: "text/html,*/*",
  rss: "application/rss+xml, application/xml;q=0.9, */*;q=0.8",
  sitemap: "application/xml, text/xml;q=0.9, */*;q=0.8",
};

/** Οι κεφαλίδες κάθε αιτήματος του αναμεταδότη: έντιμο UA, τύπος, γλώσσα. Τίποτε άλλο. */
export function honestHeaders(kind) {
  return {
    "User-Agent": HONEST_UA,
    Accept: ACCEPT[kind] ?? "*/*",
    "Accept-Language": ACCEPT_LANGUAGE,
  };
}

/** Σελίδα πρόκλησης Cloudflare: άρνηση, ΟΧΙ παροδικό σφάλμα. Δεν ξαναζητιέται. */
export function isChallenge(cfMitigated, body) {
  if (String(cfMitigated ?? "").toLowerCase() === "challenge") return true;
  return /<title>\s*Just a moment/i.test(String(body ?? "").slice(0, 4096));
}
