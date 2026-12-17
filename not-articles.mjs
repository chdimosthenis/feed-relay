/**
 * ΣΕΛΙΔΕΣ ΠΟΥ ΔΕΝ ΕΙΝΑΙ ΑΡΘΡΑ (χάρτης 8028, 14/12/2026).
 *
 * Το ερώτημα `site:` του Google News φέρνει ό,τι έχει ο τομέας: αγγελίες, φόρουμ, ετικέτες,
 * καταλόγους, pdf. Μετρημένο στη D1, 10/11-14/12, 61 πηγές Google: μόνο οι αγγελίες του Insomnia
 * ήταν 2.258 γραμμές, και κάθε μία ξόδευε μία ανάλυση από το κοινό ταβάνι.
 *
 * Κάθε κανόνας βγήκε από τίτλους και διευθύνσεις της D1, ΑΝΑ ΠΗΓΗ: το `/events/` του Γεγονότα είναι
 * ημερολόγιο, του Real Voice είναι άρθρα. Ό,τι σηκώνει κρίση (νόμοι του Taxheaven, παραστάσεις του
 * Athinorama) ΔΕΝ είναι εδώ. Τα `/amp/` είναι άρθρα και περνούν.
 *
 * Μόνο για ύλη που ήρθε από το Google. ⛔ ΔΗΜΟΣΙΟ αποθετήριο: στο log μόνο πλήθη.
 */
import { memoKey } from "./link-memo.mjs";

const TAG = /^\/tags?\//i;
const CATEGORY = /^\/category\//i;

/** `path` πάνω στο μονοπάτι, `query` πάνω στο ερώτημα, `title` στην αρχή του τίτλου. Αρκεί ένα. */
export const RULES = {
  "Insomnia": { path: /^\/(classifieds|forums|profile)\//i, title: /^\s*\d*\s*-\s*Insomnia\.gr\s*$|^\S+ - Insomnia\.gr - Insomnia\.gr$/i },
  "Taxheaven": { path: /^\/(forum|acforum|calendar|jobs|tag|nomothesia|fullpack|attachment)(\/|$)/i },
  "Κοινή Γνώμη Σύρου": { path: /^\/(tags|topic-categories)\/|^\/newsroom\/(all\/|[^/]+\/all\/?$)/i, query: /^page=\d/, title: /^by topic and area/ },
  "WomenOnly": { path: /^\/(show|latest)\/(tag|author)\//i, query: /^start=\d/, title: /^#/ },
  "Sportdog": { title: /: Ειδήσεις, Αποτελέσματα &(amp;)? Αγώνες/ },
  "Drive": { path: TAG },
  "Athinorama": { path: /^\/(tags|contributors|theatre\/guide|cinema\/moviearchive|tv\/programma)\/|\/(halls|place)\//i, query: /^page=\d+&iscroll/, title: /^Ειδήσεις με θέμα / },
  "Autotriti": { path: /^\/(epaggelmaties|newcars|data\/newcars|bestbuy)\//i },
  "BasketNews.gr": { path: /^\/gr\/(omades|paixnidia|paiktes|protathlimata|programma|teams|proigmena-statistika)(\/|\.|$)/i },
  "Energypress": { title: /^Ετικέτες \|/ },
  "Gavros": { path: /^\/tags\/|^\/article\/[^/]+\/?$/i, title: /^Tag: / },
  "Γεγονότα": { path: /^\/(events|choros-diexagogis)\//i, title: /^Εκδηλώσεις( - |$)|^Δεν υπάρχουν εκδηλώσεις/ },
  "Thesstoday": { path: /^\/roh-eidiseon(\/|$)/i, title: /^Ροή Ειδήσεων( - |$)/ },
  "Economy Today": { path: TAG, query: /^page=\d/, title: /^Νέα από Κυπριακή Οικονομία και Επιχειρήσεις Κύπρου/ },
  "Reporter Cyprus": { path: /^\/(tag|categories)\//i, title: /^Tag: / },
  "Reader": { path: TAG },
  "Forbes Greece": { path: TAG, query: /^page=\d/, title: /^Ειδήσεις με θέμα / },
  "Imerisia": { path: /^\/authors\/|^\/[^/]+\/?$/i, title: /: Τελευταία Νέα - Ειδήσεις/ },
  "iatronet": { path: /^\/tag\/|^\/\d+\/newsletter\/?$/i },
  "Kathimerini Cyprus": { path: /^\/gr\/search\//i },
  "kynigesia.gr": { path: /^\/shop\//i },
  "Stockwatch": { path: /^\/el\/categories\//i },
  "Δημοκράτης Λέσβου": { query: /^(sDate|option)=/ },
  "Η Εποχή": { path: /^\/(article_authors|articlecategories)\//i, title: /^Article (Author|Category): / },
  "Καλάβρυτα Press": { path: CATEGORY },
  "Ανεξάρτητος": { path: CATEGORY },
  "Real Voice 99.5": { path: CATEGORY },
  "BookPress": { path: /^\/component\//i },
  "AgrinioNews": { path: /^\/(kideies|xristika|protoselida-efimeridon)\/?$/i },
};

/**
 * Σε κάθε πηγή Google: αρχεία και ανεβασμένα έγγραφα. Χάρτης 8232 (17/12/2026): και το
 * `generate-post-pdf.php?id=N` (εκτύπωση PDF του ίδιου άρθρου), Metafores ×4 στη μαρτυρία των G.
 */
const FILE = /\.(pdf|docx?|xlsx?|jpe?g|png)$|^\/wp-content\/uploads\/|\/generate-post-pdf\.php$/i;

export function isNotArticleUrl(source, url) {
  let u;
  try {
    u = new URL(url);
  } catch {
    return false;
  }
  if (u.hostname === "news.google.com") return false;
  const q = u.search.slice(1);
  if (FILE.test(u.pathname) || (u.pathname === "/" && !q)) return true;
  const r = Object.hasOwn(RULES, source) ? RULES[source] : null;
  return Boolean(r && (r.path?.test(u.pathname) || r.query?.test(q)));
}

/**
 * ΣΕ ΚΑΘΕ ΠΗΓΗ GOOGLE: τίτλοι σελίδων καταλόγου (χάρτης 8195γ/8205, 16/12/2026). Μετρημένο στη D1,
 * 59 πηγές Google, 90 ημέρες: 559 από 216.200 τίτλους, όλοι κατάλογοι από ανάγνωση· 7 ημέρες σε 655
 * πηγές: 14, όλοι σε πηγές Google. Ο τίτλος του Google έχει στο τέλος « - Εκδότης», γι' αυτό
 * το «Archives»/«Αρχεία»/«Σελίδα N» επιτρέπεται και πριν από - – | /. Ένα κομμένο άρθρο χάνεται για
 * πάντα, ένας κατάλογος που περνά σβήνεται αργότερα: ο στενός κανόνας κερδίζει (8207).
 * ⛔ ΟΧΙ «αρχεία» με μικρό (ειδήσεις για αρχεία), ΟΧΙ «TAG GREECE:» (χρειάζεται «Tag:» σκέτο),
 * ΟΧΙ «Κατηγορία Α΄:» (το «:» πρέπει να ακολουθεί αμέσως).
 */
export const LISTING_TITLES = [
  // Χάρτης 8207: ΜΟΝΟ «<1-3 λέξεις> Archives|Αρχεία» από την αρχή (WordPress «<Όρος> Archives - <Site>»),
  // και ποτέ όταν η λέξη πριν είναι Γενικά/Κρατικά/Ιστορικά/Εθνικά/Δημοτικά/National/State.
  /^\s*(?:\S+\s+){0,2}(?!(?:National|State)\s)\S+\s+Archives\s*(?:$|[-–|/])/i,
  /^\s*(?:\S+\s+){0,2}(?!(?:Γενικά|Κρατικά|Ιστορικά|Εθνικά|Δημοτικά|ΓΕΝΙΚΑ|ΚΡΑΤΙΚΑ|ΙΣΤΟΡΙΚΑ|ΕΘΝΙΚΑ|ΔΗΜΟΤΙΚΑ)\s)\S+\s+Αρχεία\s*(?:$|[-–|/])/,
  /(?:^|[-–|]\s*)Σελίδα\s+\d+(?:\s*(?:από|\/)\s*\d+)?\s*(?:$|[-–|])/i,
  /^\s*(?:Tag|Tags|Author|Category|Ετικέτα|Ετικέτες|Κατηγορία)\s*[:|]/i,
];

export const isListingTitle = (title) => LISTING_TITLES.some((re) => re.test(title));

export const isNotArticleTitle = (source, title) =>
  Boolean(Object.hasOwn(RULES, source) && RULES[source].title?.test(title)) || isListingTitle(title);

const ITEM = /<item\b[\s\S]*?<\/item>/gi;
const text = (block, tag) =>
  (block.match(new RegExp(`<${tag}>\\s*(?:<!\\[CDATA\\[)?([\\s\\S]*?)(?:\\]\\]>)?\\s*</${tag}>`, "i")) ?? [])[1] ?? "";
const link = (block) => text(block, "link").replace(/&amp;/g, "&");

function cut(xml, drop) {
  let dropped = 0;
  let left = 0;
  const out = xml.replace(ITEM, (b) => {
    if (drop(b)) {
      dropped++;
      return "";
    }
    left++;
    return b;
  });
  return { xml: out, dropped, left };
}

/**
 * ΠΡΙΝ από την ανάλυση: ό,τι φαίνεται από τον τίτλο ή έχει ήδη διεύθυνση στη μνήμη. Δεν ξοδεύει
 * ανάλυση και δεν πιάνει θέση στα 25 νεότερα.
 */
export function dropByTitleOrMemo(source, xml, entries = {}) {
  return cut(xml, (b) => {
    if (isNotArticleTitle(source, text(b, "title"))) return true;
    const known = entries[memoKey(text(b, "link"))]?.[0];
    return typeof known === "string" && isNotArticleUrl(source, known);
  });
}

/** ΠΡΙΝ από την αποστολή: η διεύθυνση είναι πια του εκδότη. */
export const dropByUrl = (source, xml) => cut(xml, (b) => isNotArticleUrl(source, link(b)));

/**
 * Τι φεύγει και αν φεύγει. Όταν ΟΛΑ ήταν όχι άρθρα δεν στέλνεται τίποτα: ένα άδειο φορτίο μετρά
 * στον fetcher ως βλάβη της πηγής (`relay_no_items`). `skipped` = όσα βγήκαν πριν από την ανάλυση.
 */
export function forPost(source, xml, skipped = 0) {
  const r = dropByUrl(source, xml);
  return { ...r, send: r.left > 0 || r.dropped + skipped === 0 };
}
