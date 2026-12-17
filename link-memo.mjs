// ── Η ΜΝΗΜΗ ΣΥΝΔΕΣΜΩΝ ΤΩΝ ΚΥΡΙΩΝ ΣΤΟΧΩΝ GOOGLE NEWS ──────────────────────────
//
// ΑΠΟΦΑΣΗ ΧΕΙΡΙΣΤΗ 2026-10-05 (κανάλι 3236): «Ναι, με όριο και στάση στο 429».
// Οι στόχοι που ΖΟΥΝ από το Google News (το `url` τους είναι ερώτημα
// news.google.com, όχι ο εκδότης· 23 στις 5/10) αποθήκευαν μόνο διευθύνσεις
// `news.google.com/rss/articles/…`: 2.590 από 2.590 άρθρα σε 3 ημέρες. Ο
// αναγνώστης πήγαινε μέσω Google. Από εδώ και πέρα τα ΝΕΑ άρθρα τους φεύγουν με
// τη διεύθυνση του εκδότη· τα αποθηκευμένα μένουν όπως είναι.
//
// ⛔⛔ Ο ΚΑΝΟΝΑΣ: Η ΔΙΕΥΘΥΝΣΗ ΜΕ ΤΗΝ ΟΠΟΙΑ ΕΝΑ ΑΡΘΡΟ ΜΠΗΚΕ ΔΕΝ ΑΛΛΑΖΕΙ ΠΟΤΕ. Ο
// Worker αναγνωρίζει ένα άρθρο που ξαναστέλνεται ΜΟΝΟ από τη διεύθυνσή του
// (`loadKnownUrls`)· ο έλεγχος τίτλου πιάνει μόνο ό,τι δημοσιεύτηκε τις
// τελευταίες 6 ώρες. Άρθρο που μπήκε με σύνδεσμο Google και ξαναστέλνεται με
// διεύθυνση εκδότη μπαίνει ΔΕΥΤΕΡΗ φορά.
//
// ⛔⛔ ΚΑΙ ΤΟ ΤΙ ΕΧΕΙ ΜΠΕΙ ΤΟ ΞΕΡΕΙ ΜΟΝΟ Η D1 (κανάλι 3266). Η πρώτη γραφή
// έκρινε από τη μνήμη: ό,τι έλειπε από αυτήν στο πρώτο run, το θεωρούσε νέο.
// Μετρημένο 5/10 12:14Z: το Google News ΔΕΝ δίνει τα ίδια άρθρα σε κάθε run, και
// 4 του Taxheaven που η D1 είχε ήδη με σύνδεσμο Google (μία σελίδα του 31/8)
// μπήκαν ξανά με διεύθυνση εκδότη. Τώρα κάθε σύνδεσμος που λείπει από τη μνήμη
// ελέγχεται πρώτα στη D1 (`/known-urls` του fetcher): αν υπάρχει, κρατά το
// Google χωρίς κανένα αίτημα. Αν η D1 δεν απαντήσει, καμία ανάλυση και καμία
// εγγραφή: το φορτίο φεύγει όπως ήρθε, και το επόμενο run ξαναρωτά.
//
// Η ΜΝΗΜΗ ΕΙΝΑΙ ΟΙΚΟΝΟΜΙΑ, ΟΧΙ ΑΛΗΘΕΙΑ. Γλιτώνει την ερώτηση στη D1 και το
// αίτημα στο Google για ό,τι αποφασίστηκε ήδη, και κρατά τη διεύθυνση του
// εκδότη σταθερή. Αν χαθεί, η D1 ξαναδίνει τα ίδια: ό,τι μπήκε με Google είναι
// «γνωστό», ό,τι μπήκε με διεύθυνση εκδότη ξαναλύνεται στην ίδια διεύθυνση.
//
// ⚠ ΤΙ ΜΕΝΕΙ ΑΚΑΛΥΠΤΟ. (1) Χαμένη μνήμη ΚΑΙ άρνηση του Google στο ίδιο run: όσα
// είχαν μπει με διεύθυνση εκδότη ξαναφεύγουν με του Google. (2) Νέος σύνδεσμος
// Google για ΑΝΑΝΕΩΜΕΝΟ άρθρο: μπαίνει δεύτερη φορά, όπως έμπαινε και πριν με
// δύο συνδέσμους Google. (3) Ένα `git revert` αυτού του αρχείου: όσα έφυγαν με
// διεύθυνση εκδότη ξαναφεύγουν με του Google, ως 25 ανά πηγή.
//
// ⛔⛔ Ε1 (Ζ5, 29/11/2026, χάρτης 7115): Ο,ΤΙ ΔΕΝ ΑΝΑΛΥΘΗΚΕ ΔΕΝ ΦΕΥΓΕΙ. Ως τότε
// άρθρο που δεν αναλύθηκε (άρνηση 429/503, ταβάνι, αποτυχία, D1 χωρίς απάντηση)
// έφευγε με τον σύνδεσμο του Google και γραφόταν στη μνήμη ως `0`, «κρατά Google
// για πάντα». Μετρημένο 29/11: στις 13:01Z οι 26 πηγές του Ζ5 μπήκαν πρώτη φορά,
// η Google αρνήθηκε στην 4η κλήση, 529 έμειναν Google, και ο Worker τα έβαζε
// σιγά σιγά ως ΔΙΠΛΟΤΥΠΑ άρθρων που είχε ήδη με διεύθυνση εκδότη (191 σε 2,4
// ώρες, ≈35 ανά run). Τώρα: (α) ό,τι δεν αναλύθηκε βγαίνει από το φορτίο και ΔΕΝ
// γράφεται, οπότε το επόμενο run το ξαναρωτά· (β) η μνήμη κρατά μόνο διευθύνσεις
// εκδότη και το `KEEP_GOOGLE` = «η D1 το έχει ήδη με Google» (τότε ο Worker το
// αναγνωρίζει από το url, και ΜΟΝΟ τότε φεύγει σύνδεσμος Google)· (γ) μνήμη v1
// χάνει στη φόρτωση κάθε `0`, και τα αμφίβολα τα ξανακρίνει η D1. Στοιχεία πέρα
// από το παράθυρο βγαίνουν κι αυτά: αλλιώς θα ανέβαιναν στα 25 του Worker με Google.
// Τίμημα: στα runs με άρνηση (≈1 στα 3) τα νέα των κύριων στόχων περιμένουν ένα run.
// ⚠ `GN_PRIMARY_RESOLVE_CAP: "0"` ΔΕΝ είναι πια ήπια επαναφορά: κρατά πίσω ΚΑΘΕ νέο
// άρθρο των κύριων στόχων. Επαναφορά = `git revert` του Ε1 (ο παλιός κώδικας δεν
// διαβάζει τη v2 και ξεκινά «πρώτη φορά», όπου αποφασίζει η D1).
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";

/** Σήμα στη μνήμη: η D1 έχει ήδη το άρθρο με τον σύνδεσμο του Google. */
export const KEEP_GOOGLE = "G";

// ── ΓΡΑΜΜΕΣ «G» ΤΩΝ ΠΗΓΩΝ ΑΡΝΗΣΗΣ (χάρτης 8183, 16/12/2026) ──────────────────────
// ΕΞΑΙΡΕΣΗ ΣΤΟ Ε1, ΜΟΝΟ για στόχους με `gRow` (πηγές άρνησης, όπου η Google είναι η μόνη πόρτα):
// το άλυτο νέο στοιχείο ΦΕΥΓΕΙ με τον σύνδεσμο Google (αν έχει τίτλο) και η μνήμη το γράφει
// `PENDING_G`. Σε κάθε επόμενο run, όσο είναι στο παράθυρο, μπαίνει ΤΕΛΕΥΤΑΙΟ στην ουρά
// ανάλυσης· όταν λυθεί, φεύγει με τη διεύθυνση του εκδότη ΚΑΙ `<gn>` = ο ίδιος σύνδεσμος Google,
// και ο Worker αλλάζει την ΙΔΙΑ γραμμή (workers/fetcher/g-rows.ts, ταίριασμα με `url =`).
// Το ID του Google είναι σταθερό για το ίδιο άρθρο (κανάλι 8182: 126/126 σε when:1d/7d).
// ⛔ Ως τις 29/11 το ίδιο άρθρο έμπαινε δύο φορές επειδή ΚΑΝΕΙΣ δεν κρατούσε τον σύνδεσμο
// (Ε4: 334). Εδώ ο σύνδεσμος ζει στη μνήμη ως το λύσιμο. Διακόπτης: GN_G_ROWS=0.
export const PENDING_G = "P";
/** Ο τίτλος δεν είναι μόνο «- domain» (όρος 1 του 8183· ίδιος κανόνας με το `gRowAllowed` του Worker). */
export const hasRealTitle = (title) => (title ?? "").replace(/(?:^|\s+)-\s+[^-]*$/, "").trim() !== "";

/**
 * ΧΑΡΤΗΣ 8254: ΕΝΑ G ΑΝΑ ΠΗΓΗ + ΤΙΤΛΟ + ±12h ΣΕ ΚΑΘΕ RUN. Ο fetcher απαντά 202 και γράφει στο
 * παρασκήνιο (`ctx.waitUntil`), άρα δύο POST της ίδιας πηγής τρέχουν ΠΑΡΑΛΛΗΛΑ εκεί και ο δίδυμος
 * έλεγχός του δεν βλέπει το άλλο. Μετρημένο 17/12: AgrinioPress 49697970↔49697976, Imerisia
 * 49699721↔49699867 και 49699728↔49700047 (δύο Google ID για το ίδιο άρθρο, ίδιο fetched_at).
 * Το κλειδί (8256): ΟΛΟΚΛΗΡΟΣ ο τίτλος, μόνο κενά ενοποιημένα. ⛔ ΟΧΙ αποκοπή του τελευταίου « - …»:
 * το «Παναθηναϊκός - Ολυμπιακός: …» και το «Παναθηναϊκός - ΑΕΚ: …» θα γίνονταν ψευδείς δίδυμοι, και
 * ψευδής δίδυμος = χαμένο άρθρο. Οι δίδυμοι της Google στην ίδια πηγή έχουν ήδη τον ίδιο ακριβώς
 * τίτλο, μαζί με την ίδια ετικέτα εκδότη στο τέλος.
 */
export const G_TWIN_MS = 12 * 3600_000;
export const gTitleKey = (title) => (title ?? "").replace(/\s+/g, " ").trim();
/**
 * Ο αδελφός (ίδιος τίτλος ±12h) που ήδη γράφτηκε σε αυτό το run, ή null· αν δεν υπάρχει, γράφει
 * αυτό το στοιχείο με `ref` (null = ζωντανή G, αλλιώς το στοιχείο της ουράς).
 */
export function gSeenTwin(ctx, source, title, at, ref = null) {
  const m = (ctx.gSeen ??= new Map());
  const list = m.get(source) ?? m.set(source, []).get(source);
  const k = gTitleKey(title);
  const t = Number.isFinite(at) ? at : null;
  const hit = list.find((x) => x.k === k && (x.t === null || t === null || Math.abs(x.t - t) <= G_TWIN_MS));
  if (hit) return hit;
  list.push({ k, t, ref });
  return null;
}

/** Πόσα νεότερα του φορτίου κρατά ο Worker (`AGGREGATOR_ITEMS_PER_POST`). Μόνο
 * αυτά ελέγχονται και αναλύονται· ό,τι πέφτει πιο κάτω δεν μπαίνει στη βάση, και
 * αν ανέβει αργότερα, η D1 θα πει τότε αν το έχει. */
export const RESOLVE_WINDOW = 25;
/** Μέρες χωρίς εμφάνιση πριν σβηστεί μια εγγραφή. Το ευρύτερο ερώτημα είναι
 * `when:7d` (`wideUrl`)· ό,τι ξαναφανεί μετά, το κρίνει η D1. */
export const MEMO_TTL_DAYS = 8;

const ITEM_BLOCK = /<item\b[\s\S]*?<\/item>/gi;
const LINK = /<link>\s*([\s\S]*?)\s*<\/link>/i;
const PUBDATE = /<pubDate>([\s\S]*?)<\/pubDate>/i;
const GN_LINK = /^https?:\/\/news\.google\.com\/rss\/articles\//;

/** 27 χαρακτήρες αντί για τους ~250 του συνδέσμου: η μνήμη μένει ~1 MB. */
export const memoKey = (link) => createHash("sha1").update(link).digest("base64url");
export const dayOf = (ms) => Math.floor(ms / 86_400_000);

/** Στόχος που ΖΕΙ από το Google News: το κύριο `url` του είναι ερώτημα εκεί. */
export const isGoogleNewsPrimary = (t) =>
  /^https:\/\/news\.google\.com\//.test(t.url ?? "");

/** `found: false` σημαίνει πρώτο run ή χαμένη μνήμη· την απόφαση την παίρνει η D1.
 * Μνήμη v1 (πριν από το Ε1): κάθε `0` σβήνεται (`purged`), οι διευθύνσεις μένουν. */
export function loadMemo(path) {
  try {
    const m = JSON.parse(readFileSync(path, "utf8"));
    if (m && (m.v === 1 || m.v === 2) && m.t && typeof m.t === "object") {
      let purged = 0;
      for (const entries of Object.values(m.t)) {
        for (const [k, e] of Object.entries(entries)) {
          if (!Array.isArray(e) || typeof e[0] !== "string" || !e[0]) {
            delete entries[k];
            purged++;
          }
        }
      }
      m.v = 2;
      return { memo: m, found: true, purged };
    }
  } catch {
    // λείπει ή είναι χαλασμένη: ίδια μεταχείριση με την πρώτη φορά
  }
  return { memo: { v: 2, t: {} }, found: false, purged: 0 };
}

/** Σβήνει ό,τι δεν φάνηκε για `MEMO_TTL_DAYS`· κρατά το κλειδί του στόχου. */
export function saveMemo(path, memo, today) {
  let kept = 0;
  let pruned = 0;
  for (const entries of Object.values(memo.t)) {
    for (const [k, e] of Object.entries(entries)) {
      if (e[1] < today - MEMO_TTL_DAYS) {
        delete entries[k];
        pruned++;
      } else kept++;
    }
  }
  writeFileSync(path, JSON.stringify(memo));
  return { kept, pruned };
}

/**
 * ΤΕΛΕΥΤΑΙΑ ΣΤΗ ΣΕΙΡΑ, ΟΧΙ ΕΞΩ (χάρτης 7971, 13/12/2026). Στη Liberal.gr οι 55 από τους 100
 * τίτλους του Google είναι σελίδες ετικετών («ΠΡΟΫΠΟΛΟΓΙΣΜΟΣ»), που ο fetcher απορρίπτει αφού
 * έχουν ήδη ξοδέψει ανάλυση. 4 αληθινά άρθρα τον μήνα έχουν όμως τίτλο μόνο με κεφαλαία, άρα
 * δεν πετιούνται: αναλύονται μετά από όλα τα άλλα όλων των πηγών. Το ίδιο, για ΚΑΘΕ πηγή, ο
 * άδειος τίτλος («- gavros.gr», χάρτης 7981: 19 από τα 28 της Gavros που βγήκαν χωρίς ανάλυση).
 */
export const LATE_TITLE_SOURCES = new Set(["Liberal.gr"]);
const TITLE = /<title>([\s\S]*?)<\/title>/i;
export const isLateTitle = (source, title) => {
  if (!title) return false;
  const bare = title.replace(/(?:^|\s+)-\s+[^-]*$/, "").trim();
  return bare === "" || (LATE_TITLE_SOURCES.has(source) && !/\p{Ll}/u.test(bare));
};

/** Τα στοιχεία με σύνδεσμο Google, νεότερα πρώτα, με τη σειρά του Worker
 * (`newestFirstForCap`): σταθερή, ισοπαλία με τη σειρά του εγγράφου, χωρίς
 * ημερομηνία στο τέλος. */
export function primaryItems(xml) {
  const out = [];
  for (const block of xml.match(ITEM_BLOCK) ?? []) {
    const l = block.match(LINK);
    if (!l || !GN_LINK.test(l[1])) continue;
    const d = block.match(PUBDATE);
    const t = d ? Date.parse(d[1].trim()) : NaN;
    out.push({ link: l[1], t: Number.isFinite(t) ? t : -Infinity, i: out.length, title: (block.match(TITLE) ?? [])[1]?.trim() ?? "" });
  }
  return out.sort((a, b) => b.t - a.t || a.i - b.i);
}

/** Κοινό για όλο το run: το ταβάνι και η στάση ισχύουν για όλους τους στόχους μαζί. */
export function newRunContext(budget) {
  return {
    budget,
    refused: false,
    refusedAt: null,
    calls: 0,
    fresh: 0,
    stored: 0,
    resolved: 0,
    keptCap: 0,
    keptRefused: 0,
    held: 0,
    failures: 0,
    checkFailed: 0,
    recheck: 0,
    recheckGone: 0,
  };
}

/** Σημειώνει την άρνηση του Google μία φορά· από εκεί και πέρα καμία νέα ανάλυση. */
export function markRefused(ctx) {
  if (!ctx.refused) {
    ctx.refused = true;
    ctx.refusedAt = new Date().toISOString().slice(11, 19);
  }
}

/**
 * Διαλέγει, ανά σύνδεσμο Google των νεότερων, ποια διεύθυνση φεύγει, και
 * γυρίζει το φορτίο με τις διευθύνσεις του εκδότη στη θέση τους.
 *
 * `known(links)` γυρίζει το σύνολο όσων συνδέσμων η D1 έχει ήδη· πετά σφάλμα αν
 * δεν απαντήσει. `resolve(link)` γυρίζει τη διεύθυνση ή null· πετά σφάλμα με
 * `refused: true` όταν το Google αρνείται (429/503). Τότε σταματά ΚΑΘΕ ανάλυση
 * του run, και ό,τι δεν αναλύθηκε ΜΕΝΕΙ ΠΙΣΩ για το επόμενο run (Ε1).
 */
export async function resolvePrimaryLinks({ source, xml, memo, ctx, today, resolve, known, concurrency = 4 }) {
  const plan = await planPrimary({ source, xml, memo, today, known });
  await resolveFair([plan], ctx, resolve, concurrency);
  return finalizePrimary(plan, ctx, today);
}

/**
 * Χάρτης 7290/7293: ΠΡΩΤΟ ΜΙΣΟ. Μνήμη και D1 για τα νεότερα ενός κύριου στόχου,
 * χωρίς κανένα αίτημα στο Google. Γυρίζει την ουρά όσων θέλουν ανάλυση.
 */
export async function planPrimary({ source, xml, memo, today, known, gRows = false }) {
  const cold = !Object.hasOwn(memo.t, source);
  if (cold) memo.t[source] = {};
  const entries = memo.t[source];
  const seen = new Map();
  const fresh = [];
  // ⛔ 2Α (Ζ5, 30/11/2026, χάρτης 7405/7406): ΤΟ `KEEP_GOOGLE` ΞΑΝΑΡΩΤΙΕΤΑΙ ΣΕ
  // ΚΑΘΕ RUN. Ως τότε ένα «G» δεν ξαναελεγχόταν ποτέ: ο σύνδεσμος Google έφευγε
  // όπως ήταν, με τη βεβαιότητα ότι ο Worker τον αναγνωρίζει από το url. Η Ε4
  // (29/11 21:23Z) έσβησε 305 τέτοιες γραμμές ως διπλές· η μνήμη έλεγε ακόμη «G»,
  // ο Worker δεν τις βρήκε, και 5 ξαναμπήκαν ως τις 21:48Z (κανάλι 7403). Τώρα κάθε
  // «G» του παραθύρου μπαίνει στο ΙΔΙΟ ερώτημα της D1 με τα νέα (καμία νέα κλήση):
  // αν η D1 το έχει, μένει «G»· αν όχι, η εγγραφή σβήνεται και αναλύεται όπως κάθε
  // νέο (η διεύθυνση του εκδότη είναι γνωστή στον Worker, π.χ. η keep της Ε4)· αν
  // δεν λυθεί, μένει πίσω (Ε1). Αν η D1 δεν απαντήσει, ΚΑΙ τα «G» μένουν πίσω.
  // Κανόνας: ΣΥΝΔΕΣΜΟΣ GOOGLE ΦΕΥΓΕΙ ΜΟΝΟ ΑΝ Η D1 ΤΟΝ ΕΧΕΙ ΣΕ ΑΥΤΟ ΤΟ RUN.
  const recheck = [];
  const upgrade = [];
  let reused = 0;
  primaryItems(xml).forEach((it, pos) => {
    if (seen.has(it.link)) return;
    const key = memoKey(it.link);
    seen.set(it.link, key);
    const e = entries[key];
    if (e && typeof e[0] === "string" && e[0]) {
      e[1] = today;
      if (e[0] === KEEP_GOOGLE) {
        if (pos < RESOLVE_WINDOW) recheck.push({ link: it.link, key });
      } else if (e[0] === PENDING_G) {
        // Έφυγε ήδη με Google· τώρα ψάχνει τη διεύθυνση του εκδότη, μετά από όλα τα ζωντανά.
        if (gRows && pos < RESOLVE_WINDOW) upgrade.push({ link: it.link, key, title: it.title, at: it.t, late: true, up: true });
      } else if (pos < RESOLVE_WINDOW) reused++;
      return;
    }
    if (e) delete entries[key];
    if (pos < RESOLVE_WINDOW) fresh.push({ link: it.link, key, title: it.title, at: it.t, ...(isLateTitle(source, it.title) ? { late: true } : {}) });
  });

  // Η D1 πρώτα: ό,τι έχει ήδη μπει κρατά τη διεύθυνση με την οποία μπήκε.
  let stored = new Set();
  let checkFailed = false;
  if (fresh.length || recheck.length) {
    try {
      stored = await known([...fresh, ...recheck].map((f) => f.link));
    } catch {
      checkFailed = true;
    }
  }
  // «G» που η D1 δεν έχει πια: σβήνεται, και από εδώ και πέρα είναι νέο.
  const gone = checkFailed ? [] : recheck.filter((f) => !stored.has(f.link));
  for (const f of gone) delete entries[f.key];
  // Τα «G» που η D1 επιβεβαίωσε ΣΕ ΑΥΤΟ ΤΟ RUN· μόνο αυτά φεύγουν με Google. Χωρίς
  // απάντηση της D1 κανένα (η μνήμη μένει ως έχει). Και τα «G» πέρα από το
  // παράθυρο μένουν πίσω: όταν βγαίνουν τα κρατημένα, ανεβαίνουν στα 25 του Worker.
  const confirmed = new Set(
    checkFailed ? [] : [...fresh, ...recheck].filter((f) => stored.has(f.link)).map((f) => f.key),
  );
  const queue = checkFailed
    ? []
    : [...fresh.filter((f) => !stored.has(f.link)), ...gone, ...upgrade];
  return {
    source, xml, entries, cold, fresh, stored, checkFailed, reused,
    recheck: recheck.length, gone, confirmed, gRows, upgrade,
    queue, attempted: queue.length, got: new Map(), failures: 0, refusedHere: 0,
  };
}

/**
 * Χάρτης 7290/7293: ΤΟ ΚΟΙΝΟ ΤΑΒΑΝΙ ΜΟΙΡΑΖΕΤΑΙ ΚΥΚΛΙΚΑ, ΧΩΡΙΣ ΑΠΩΛΕΙΑ. Μία ανάλυση
 * από κάθε πηγή με ουρά, με τη σειρά των `plans`, και ξανά από την αρχή, ώσπου να
 * τελειώσει το ταβάνι, να αρνηθεί το Google ή να αδειάσουν οι ουρές. Αν όλες οι
 * ουρές χωρούν στο ταβάνι, αναλύονται όλες· αλλιώς κάθε πηγή παίρνει όσο οι
 * άλλες (max-min) και καμία χωρητικότητα δεν μένει αχρησιμοποίητη. Ίδια στάση
 * με πριν: μετά την πρώτη άρνηση καμία νέα κλήση.
 */
export async function resolveFair(plans, ctx, resolve, concurrency = 4) {
  // Η σειρά των κλήσεων: γύρος 1 = το 1ο στοιχείο κάθε πηγής, γύρος 2 = το 2ο, …
  const order = [];
  const depth = Math.max(0, ...plans.map((p) => p.queue.length));
  for (const late of [false, true]) {
    const part = plans.map((p) => [p, p.queue.filter((f) => Boolean(f.late) === late)]);
    for (let k = 0; k < depth; k++) {
      for (const [p, q] of part) if (k < q.length) order.push([p, q[k]]);
    }
  }
  for (const p of plans) p.queue = [];
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(concurrency, order.length) }, async () => {
      for (;;) {
        if (ctx.refused || ctx.budget <= 0) return;
        if (next >= order.length) return;
        const [p, f] = order[next++];
        ctx.budget--;
        ctx.calls++;
        try {
          const real = await resolve(f.link);
          if (real) p.got.set(f.link, real);
          else p.failures++;
        } catch (e) {
          if (e && e.refused) {
            p.refusedHere++;
            markRefused(ctx);
          } else p.failures++;
        }
      }
    }),
  );
  // Ό,τι δεν ρωτήθηκε γυρίζει στην ουρά της πηγής του (για το notTried).
  for (let i = next; i < order.length; i++) order[i][0].queue.push(order[i][1]);
}

/** ΔΕΥΤΕΡΟ ΜΙΣΟ: γράφει μνήμη και μετρητές, και γυρίζει το φορτίο της πηγής. */
export function finalizePrimary(plan, ctx, today) {
  const { entries, fresh, stored, checkFailed, got, attempted, failures, refusedHere } = plan;
  const gone = plan.gone ?? [];
  // Χωρίς απάντηση της D1 δεν καταγράφεται τίποτα: το επόμενο run ξαναρωτά.
  // Ε1: γράφεται ΜΟΝΟ ό,τι αποφασίστηκε (διεύθυνση εκδότη ή «η D1 το έχει»).
  let gSent = 0;
  const withGn = new Set();
  if (!checkFailed) {
    for (const f of fresh) {
      if (stored.has(f.link)) entries[f.key] = [KEEP_GOOGLE, today];
      else if (got.has(f.link)) entries[f.key] = [got.get(f.link), today];
      // 8183: πηγή άρνησης, άλυτο, με τίτλο ⇒ φεύγει με Google και περιμένει το λύσιμο.
      else if (plan.gRows && hasRealTitle(f.title)) {
        entries[f.key] = [PENDING_G, today];
        // 8254: ο δίδυμος της ίδιας αποστολής φεύγει (ο fetcher τον κόβει)· οι ουρά-G το βλέπουν.
        gSeenTwin(ctx, plan.source, f.title, f.at);
        gSent++;
      }
    }
    // 2Α: ένα «G» που χάθηκε από τη D1 γράφεται ξανά ΜΟΝΟ με διεύθυνση εκδότη.
    for (const f of gone) if (got.has(f.link)) entries[f.key] = [got.get(f.link), today];
    for (const f of plan.upgrade ?? []) {
      if (!got.has(f.link)) continue;
      entries[f.key] = [got.get(f.link), today];
      withGn.add(f.key);
    }
  }

  const { xml: out, held } = holdUnresolved(plan.xml, entries, plan.confirmed ?? null, withGn);

  // Ό,τι έμεινε στην ουρά δεν ρωτήθηκε ποτέ: λόγω στάσης ή λόγω ταβανιού.
  const notTried = plan.queue.length;
  const storedHere = checkFailed ? 0 : fresh.filter((f) => stored.has(f.link)).length;
  ctx.fresh += attempted;
  ctx.stored += storedHere;
  ctx.resolved += got.size;
  ctx.failures += failures;
  ctx.keptRefused += refusedHere;
  if (ctx.refused) ctx.keptRefused += notTried;
  else ctx.keptCap += notTried;
  if (checkFailed) ctx.checkFailed++;
  ctx.recheck += plan.recheck ?? 0;
  ctx.recheckGone += gone.length;
  ctx.held += held;
  ctx.gSent = (ctx.gSent ?? 0) + gSent;
  ctx.gUpgraded = (ctx.gUpgraded ?? 0) + withGn.size;
  return {
    gSent,
    gUpgraded: withGn.size,
    xml: out,
    held,
    cold: plan.cold,
    checkFailed,
    fresh: attempted,
    stored: storedHere,
    resolved: got.size,
    failures,
    refused: refusedHere,
    notTried,
    reused: plan.reused,
    recheck: plan.recheck ?? 0,
    recheckGone: gone.length,
  };
}

/**
 * Ε1: ανά στοιχείο με σύνδεσμο Google, μόνο τρία αποτελέσματα: διεύθυνση
 * εκδότη στη θέση του (και στο <link> και στην περιγραφή), ο σύνδεσμος Google
 * όπως είναι όταν η D1 τον έχει ήδη (`KEEP_GOOGLE`), αλλιώς το στοιχείο ΒΓΑΙΝΕΙ.
 * Τα στοιχεία χωρίς σύνδεσμο Google δεν αγγίζονται. Με `{}` βγάζει κάθε στοιχείο
 * Google: αυτό κάνει το relay.mjs όταν η ανάλυση σπάσει.
 */
export function holdUnresolved(xml, entries, confirmed = null, withGn = null) {
  let held = 0;
  const out = xml.replace(ITEM_BLOCK, (block) => {
    const l = block.match(LINK);
    if (!l || !GN_LINK.test(l[1])) return block;
    const u = entries[memoKey(l[1])]?.[0];
    // 8183: έφυγε (ή ξαναφεύγει) με Google· ο Worker το αναγνωρίζει από το url.
    if (u === PENDING_G) return block;
    // 8183: λύθηκε τώρα ένα «P»: διεύθυνση εκδότη ΚΑΙ ο σύνδεσμος Google με τον οποίο μπήκε.
    if (withGn?.has(memoKey(l[1])) && typeof u === "string" && u)
      return block.split(l[1]).join(escapeXml(u)).replace(/<\/item>\s*$/i, `<gn>${l[1]}</gn></item>`);
    // 2Α: με `confirmed`, «G» φεύγει ΜΟΝΟ αν η D1 το επιβεβαίωσε σε αυτό το run.
    if (u === KEEP_GOOGLE && (!confirmed || confirmed.has(memoKey(l[1])))) return block;
    if (u === KEEP_GOOGLE) {
      held++;
      return "";
    }
    if (typeof u === "string" && u) return block.split(l[1]).join(escapeXml(u));
    held++;
    return "";
  });
  return { xml: out, held };
}

function escapeXml(u) {
  return u.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
