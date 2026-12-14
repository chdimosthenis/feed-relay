// ── Η ΑΝΑΛΥΣΗ ΤΗΣ ΔΙΕΥΘΥΝΣΗΣ ΤΟΥ ΣΥΛΛΕΚΤΗ ─────────────────────────────────
//
// ΤΟ ΠΡΟΒΛΗΜΑ, ΜΕΤΡΗΜΕΝΟ 2026-08-18. Όταν ο εκδότης αρνείται και ο Worker
// αποφασίζει «aggregator», ό,τι στέλνουμε κουβαλά διευθύνσεις
// `news.google.com/rss/articles/...`. Στη βάση μπήκαν έτσι **584 άρθρα σε 24
// ώρες**, από 30 πηγές που όλες έχουν δική τους πόρτα. Ο αναγνώστης πατά και
// φεύγει σε ανακατεύθυνση του Google αντί για τον εκδότη, και το αρχείο κρατά
// διεύθυνση που δεν ελέγχουμε και μπορεί να πάψει να λύνεται.
//
// ⛔⛔ ΓΙΑΤΙ ΕΔΩ ΚΑΙ ΟΧΙ ΣΤΟΝ WORKER. Η ανάλυση χρειάζεται ΔΥΟ αιτήματα προς το
// Google ανά άρθρο, και το πρώτο κατεβάζει ~580 KB. Ο Worker τρέχει από το
// ΚΟΙΝΟ ΕΥΡΟΣ ΔΙΕΥΘΥΝΣΕΩΝ ΤΗΣ CLOUDFLARE, που το Google ήδη περιορίζει: την ίδια
// μέρα, δύο διαφορετικά ερωτήματα από τον Worker γύρισαν **HTTP 503 «Sorry...»**
// ενώ από άλλη γραμμή έδιναν 200. Ανάλυση από εκεί δεν θα δούλευε, και θα
// έτρωγε τον ίδιο προϋπολογισμό που χρειάζεται η ίδια η εφεδρεία. Ο
// αναμεταδότης τρέχει από αλλού και ΗΔΗ μιλά επιτυχώς με το Google — αυτός
// έφερε το feed που διορθώνουμε.
//
// ⚠ Η ΜΟΡΦΗ ΔΕΝ ΑΠΟΚΩΔΙΚΟΠΟΙΕΙΤΑΙ ΤΟΠΙΚΑ, ΔΟΚΙΜΑΣΤΗΚΕ. Το φορτίο `CBMi…` είναι
// σήμερα η αδιαφανής μορφή `AU_yq…` και ΔΕΝ ενσωματώνει τη διεύθυνση: το
// base64 δίνει σκουπίδια. Ούτε αρκεί ένα GET — η σελίδα που γυρίζει είναι το
// κέλυφος 590 KB και ο τομέας του εκδότη εμφανίζεται **μηδέν φορές** μέσα του.
// Χρειάζεται το ζεύγος `data-n-a-sg` / `data-n-a-ts` / `data-n-a-id` από τη
// σελίδα και μία εσωτερική κλήση. Μετρήθηκε **8 στα 8**, μέσος χρόνος 1,3s.
//
// ⛔ ΚΑΙ ΠΟΤΕ ΔΕΝ ΧΑΝΕΤΑΙ ΑΡΘΡΟ. Κάθε αστοχία κρατά την ΑΡΧΙΚΗ διεύθυνση: μια
// διεύθυνση Google είναι χειρότερη από του εκδότη, αλλά ασύγκριτα καλύτερη από
// άρθρο που δεν μπήκε. Η εναλλακτική «απόρριψε το υποκατάστατο» απορρίφθηκε
// ρητά από τον χειριστή γι' αυτόν ακριβώς τον λόγο.
/** Πόσες παράλληλα. Τέσσερις: αρκετά για να μη διαρκεί λεπτά, λίγα για να μη
 * μοιάζει με επίθεση σε endpoint που δεν είναι δημόσιο συμβόλαιο. */
export const RESOLVE_CONCURRENCY = 4;

/** ⛔ Η ΑΡΝΗΣΗ ΤΟΥ GOOGLE ΔΕΝ ΕΙΝΑΙ null (κανάλι 3236, «στάση στο 429»). Ένα
 * null λέει «αυτό το άρθρο δεν λύθηκε, πήγαινε στο επόμενο»· μια άρνηση λέει
 * «σταμάτα να ρωτάς». Το 503 μετρά επίσης: είναι η σελίδα «Sorry…» που το
 * Google έδωσε για τον ίδιο λόγο στον Worker στις 18/8. */
const REFUSAL_STATUS = new Set([429, 503]);
function refusal(status) {
  const e = new Error(`Google HTTP ${status}`);
  e.refused = true;
  e.status = status;
  return e;
}

/**
 * ⛔ Η ΑΠΑΝΤΗΣΗ ΔΙΑΒΑΖΕΤΑΙ ΩΣ JSON, ΟΧΙ ΜΕ REGEX ΠΑΝΩ ΣΤΟ ΚΕΙΜΕΝΟ (5/10).
 * Η διεύθυνση έρχεται ΔΙΠΛΑ κωδικοποιημένη (JSON μέσα σε συμβολοσειρά JSON), και
 * το Google γράφει το «=» ως `\u003d` και το «&» ως `\u0026`. Η regex σταματά
 * στο πρώτο «\», άρα κάθε διεύθυνση με ερώτημα κοβόταν. Μετρημένα στη D1:
 * «…generate-post-pdf.php?id» (Metafores Press), «…?query-b1700bfd-page»
 * (Thesstoday). Δύο άρθρα κομμένα στην ίδια διεύθυνση γίνονται ΕΝΑ για τον
 * Worker: το δεύτερο κρίνεται «γνωστό» και δεν μπαίνει ποτέ. Η regex μένει μόνο
 * ως εφεδρεία, αν η μορφή αλλάξει: τότε η συμπεριφορά είναι η παλιά.
 */
export function garturlFrom(txt) {
  try {
    const outer = JSON.parse(txt.slice(txt.indexOf("[")));
    for (const row of outer) {
      if (!Array.isArray(row) || row[0] !== "wrb.fr" || typeof row[2] !== "string") continue;
      const inner = JSON.parse(row[2]);
      const u = Array.isArray(inner) && inner[0] === "garturlres" ? inner[1] : null;
      if (typeof u === "string" && /^https?:\/\/(?!news\.google|www\.google)/.test(u)) return u;
    }
  } catch {
    // άλλη μορφή: η παλιά ανάγνωση από κάτω
  }
  const hit = txt.match(/https?:\/\/(?!news\.google|www\.google)[^"\\]{10,400}/);
  return hit ? hit[0] : null;
}

export async function resolveGoogleNewsUrl(gurl, identityHeaders) {
  const page = await fetch(gurl, {
    headers: { ...identityHeaders, Accept: "text/html,*/*" },
    redirect: "follow",
    signal: AbortSignal.timeout(20_000),
  });
  if (REFUSAL_STATUS.has(page.status)) throw refusal(page.status);
  if (!page.ok) return null;
  const body = await page.text();
  const sg = body.match(/data-n-a-sg="([^"]+)"/);
  const ts = body.match(/data-n-a-ts="([^"]+)"/);
  const id = body.match(/data-n-a-id="([^"]+)"/);
  // ⚠ ΑΝ ΤΑ ΤΡΙΑ ΛΕΙΨΟΥΝ, ΤΟ GOOGLE ΑΛΛΑΞΕ ΣΕΛΙΔΑ. Δεν μαντεύουμε· γυρίζουμε
  // null και το άρθρο κρατά την αρχική του διεύθυνση.
  if (!sg || !ts || !id) return null;
  const req = JSON.stringify([
    [
      [
        "Fbv4je",
        JSON.stringify([
          "garturlreq",
          [
            ["X", "X", ["X", "X"], null, null, 1, 1, "US:en", null, 1, null, null, null, null, null, 0, 1],
            "X", "X", 1, [1, 1, 1], 1, 1, null, 0, 0, null, 0,
          ],
          id[1], Number(ts[1]), sg[1],
        ]),
        null,
        "generic",
      ],
    ],
  ]);
  const rpc = await fetch("https://news.google.com/_/DotsSplashUi/data/batchexecute", {
    method: "POST",
    headers: {
      ...identityHeaders,
      "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8",
    },
    body: "f.req=" + encodeURIComponent(req),
    signal: AbortSignal.timeout(20_000),
  });
  if (REFUSAL_STATUS.has(rpc.status)) throw refusal(rpc.status);
  if (!rpc.ok) return null;
  return garturlFrom(await rpc.text());
}
