import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { RULES, dropByTitleOrMemo, dropByUrl, forPost, isListingTitle, isNotArticleTitle, isNotArticleUrl } from "./not-articles.mjs";
import { memoKey } from "./link-memo.mjs";

const item = (title, link) => `<item><title>${title}</title><link>${link}</link><pubDate>Mon, 14 Dec 2026 05:00:00 GMT</pubDate></item>`;
const feed = (...items) => `<rss><channel><title>x</title>${items.join("")}</channel></rss>`;
const G = (id) => `https://news.google.com/rss/articles/${id}?oc=5`;

const NOT = [
  ["Insomnia", "https://www.insomnia.gr/classifieds/item/2558742-iphone-12/?clubId=3"],
  ["Insomnia", "https://www.insomnia.gr/forums/topic/857953-x/"],
  ["Taxheaven", "https://www.taxheaven.gr/forum/topics/16991/x"],
  ["Taxheaven", "https://www.taxheaven.gr/acforum/tags/x/"],
  ["Κοινή Γνώμη Σύρου", "https://www.koinignomi.gr/tags/hreoseis-neroy"],
  ["Κοινή Γνώμη Σύρου", "https://www.koinignomi.gr/newsroom/all/syros?page=97"],
  ["Κοινή Γνώμη Σύρου", "https://www.koinignomi.gr/newsroom/athlitismos/all?page=538"],
  ["WomenOnly", "https://womenonly.skai.gr/show/tag/PILATES"],
  ["Drive", "https://www.drive.gr/tags/kvasiny"],
  ["Gavros", "https://www.gavros.gr/article/podosfairo?page=5450"],
  ["BasketNews.gr", "https://basketnews.com/gr/omades/29-aek-bc/misthoi.html"],
  ["Δημοκράτης Λέσβου", "https://www.dimokratis.gr/index.php?sDate=2026-12-02"],
  ["Stockwatch", "https://www.stockwatch.com.cy/storage/library/6b0037e767fa8.pdf"],
  ["MAG24", "https://www.mag24.gr/wp-content/uploads/2026/12/x.pdf"],
  ["Seleo", "https://www.seleo.gr/"],
];
const YES = [
  ["Insomnia", "https://www.insomnia.gr/articles/gaming/x/"],
  ["Taxheaven", "https://www.taxheaven.gr/news/74837/anegersh"],
  ["Taxheaven", "https://www.taxheaven.gr/law/5355/2026"],
  ["Κοινή Γνώμη Σύρου", "https://www.koinignomi.gr/newsroom/politiki/2026/12/10/x.html"],
  ["WomenOnly", "https://womenonly.skai.gr/news/tv-news/x"],
  ["Drive", "https://www.drive.gr/news/kosmos/x"],
  ["Gavros", "https://www.gavros.gr/article/podosfairo/12345-mpeili"],
  ["Δημοκράτης Λέσβου", "https://www.dimokratis.gr/index.php?article=2026-12-1__dorean_seminaria"],
  ["Real Voice 99.5", "https://realvoice995.gr/events/o-syllogos-symiakon/"],
  ["Γεγονότα", "https://gegonota.news/event/mikro-sinema/"],
  ["Defence Point", "https://www.defence-point.gr/?p=943610"],
  // Μία διαδρομή κρίνεται μόνο στη δική της πηγή.
  ["Reader", "https://www.reader.gr/pop-culture/events/x/669048"],
];

test("διευθύνσεις που δεν είναι άρθρα κόβονται, τα άρθρα περνούν", () => {
  for (const [s, u] of NOT) assert.equal(isNotArticleUrl(s, u), true, `${s} ${u}`);
  for (const [s, u] of YES) assert.equal(isNotArticleUrl(s, u), false, `${s} ${u}`);
});

test("άκυρη διεύθυνση, σύνδεσμος Google και άγνωστη πηγή περνούν", () => {
  assert.equal(isNotArticleUrl("Insomnia", "σκουπίδι"), false);
  assert.equal(isNotArticleUrl("Insomnia", G("a")), false);
  assert.equal(isNotArticleUrl("Άλλη", "https://example.gr/classifieds/1"), false);
});

test("τίτλοι ετικέτας κόβονται μόνο στη δική τους πηγή", () => {
  assert.equal(isNotArticleTitle("WomenOnly", "#PILATES ΘΕΡΜΙΔΕΣ - WomenOnly"), true);
  assert.equal(isNotArticleTitle("Kathimerini Cyprus", "#PoliticsBlog Αβέρωφ, ΑΚΕΛ"), false);
  assert.equal(isNotArticleTitle("Sportdog", "Euro 2027: Ειδήσεις, Αποτελέσματα &amp; Αγώνες - Sportdog"), true);
  assert.equal(isNotArticleTitle("Sportdog", "Euro 2027: Ειδήσεις, Αποτελέσματα & Αγώνες"), true);
  assert.equal(isNotArticleTitle("Sportdog", "Euro 2027: Τα αποτελέσματα και οι αγώνες"), false);
  assert.equal(isNotArticleTitle("Energypress", "Ετικέτες | αγωγοί - energypress.gr"), true);
  assert.equal(isNotArticleTitle("Γεγονότα", "Εκδηλώσεις - Γεγονότα"), true);
  assert.equal(isNotArticleTitle("Γεγονότα", "Εκδηλώσεις για το Πολυτεχνείο"), false);
});

test("ΠΡΙΝ από την ανάλυση: βγαίνουν με τίτλο ή με διεύθυνση που ξέρει ήδη η μνήμη", () => {
  const xml = feed(item("#ΤΑΓ", G("a")), item("Άρθρο", G("b")), item("Γνωστή ετικέτα", G("c")), item("Δεύτερο", G("d")));
  const entries = {
    [memoKey(G("c"))]: ["https://womenonly.skai.gr/show/tag/X", 1],
    [memoKey(G("d"))]: ["https://womenonly.skai.gr/news/tv-news/x", 1],
  };
  const r = dropByTitleOrMemo("WomenOnly", xml, entries);
  assert.equal(r.dropped, 2);
  assert.ok(r.xml.includes(G("b")) && r.xml.includes(G("d")));
  assert.ok(!r.xml.includes(G("a")) && !r.xml.includes(G("c")));
});

test("ΠΡΙΝ από την αποστολή: βγαίνουν με διεύθυνση, και μετριέται τι έμεινε", () => {
  const ad = item("iPhone", "https://www.insomnia.gr/classifieds/item/1-x/?a=1&amp;b=2");
  const art = item("Άρθρο", "https://www.insomnia.gr/articles/x/");
  assert.deepEqual(dropByUrl("Insomnia", feed(ad, art)), { xml: feed(art), dropped: 1, left: 1 });
  assert.equal(dropByUrl("Insomnia", feed(ad)).left, 0);
  assert.deepEqual(dropByUrl("Insomnia", feed(art)), { xml: feed(art), dropped: 0, left: 1 });
});

test("άδειο φορτίο φεύγει μόνο όταν δεν το αδειάσαμε εμείς", () => {
  const ad = item("iPhone", "https://www.insomnia.gr/classifieds/item/1-x/");
  const art = item("Άρθρο", "https://www.insomnia.gr/articles/x/");
  assert.equal(forPost("Insomnia", feed(ad)).send, false);
  assert.equal(forPost("Insomnia", feed(), 3).send, false);
  assert.equal(forPost("Insomnia", feed(ad, art)).send, true);
  // Άδεια από μόνη της: ο fetcher πρέπει να το μάθει, όπως σήμερα.
  assert.equal(forPost("Insomnia", feed()).send, true);
});

test("κάθε κανόνας αναφέρεται σε πηγή που υπάρχει στο targets.json", () => {
  const t = JSON.parse(readFileSync(new URL("./targets.json", import.meta.url), "utf8"));
  const names = new Set((Array.isArray(t) ? t : t.targets).map((x) => x.source));
  for (const s of Object.keys(RULES)) assert.ok(names.has(s), s);
});

test("το relay.mjs φιλτράρει και πριν από την ανάλυση και πριν από κάθε αποστολή Google", () => {
  const src = readFileSync(new URL("./relay.mjs", import.meta.url), "utf8");
  const plan = src.indexOf("await planPrimary(");
  const pre = src.indexOf("dropByTitleOrMemo(p.t.source");
  assert.ok(pre > 0 && pre < plan, "πριν από την planPrimary");
  const post = src.indexOf("async function postOne(");
  const cut = src.indexOf("forPost(t.source", post);
  assert.ok(cut > post && cut < src.indexOf("/ingest-external`", post), "μέσα στην postOne, πριν από το αίτημα");
});

test("Insomnia: σελίδες χωρίς τίτλο, με σκέτο αριθμό ή προφίλ χρήστη (14/12, 21 από τα 23 που περίμεναν)", () => {
  for (const t of ["- Insomnia.gr", " - Insomnia.gr", "9 - Insomnia.gr", "0 - Insomnia.gr", "padelis100 - Insomnia.gr - Insomnia.gr"]) assert.equal(isNotArticleTitle("Insomnia", t), true, t);
  for (const t of ["Ξανά αποκλεισμοί κατά λάθος στο Xbox, αυτή τη φορά για ένα achievement του GTA 6 - Insomnia.gr", "2026 - Insomnia.gr: ο απολογισμός - Insomnia.gr", "Android 18 - Insomnia.gr", ""]) assert.equal(isNotArticleTitle("Insomnia", t), false, t);
  assert.equal(isNotArticleTitle("Gavros", "- gavros.gr"), false);
});

// Χάρτης 8205: γενικός κανόνας τίτλων καταλόγου σε ΚΑΘΕ πηγή Google, στη μορφή «… - Εκδότης».
test("κατάλογοι από τον τίτλο σε κάθε πηγή: Archives, Αρχεία, Σελίδα N, Tag:/Ετικέτες |", () => {
  for (const t of [
    "ΟΔΙΚΕΣ Archives - Metafores Press",
    "ΤΟΥΡΙΣΜΟΣ Archives - Σελίδα 8971 από 8972 - money-tourism.gr",
    "ΚΑΒΑΛΑ Archives | Σελίδα 1061 από 1061 - ENA",
    "hotel Archives - ΧΡΗΜΑ &amp; ΤΟΥΡΙΣΜΟΣ money-tourism.gr - money-tourism.gr",
    "MMM Αρχεία - Metafores Press",
    "πολιτική Αρχεία - ΕΦΗΜΕΡΙΔΑ ΚΟΖΑΝΗ",
    "Ειδήσεις τώρα - σελίδα 31419/31419 - Newsbeast",
    "ΑΣΤΥΝΟΜΙΚΑ - Σελίδα 766 από 766 - Seleo.gr",
    "Σελίδα 2282 - money-tourism.gr",
    "ΟΛΕΣ ΟΙ ΕΙΔΗΣΕΙΣ – Σελίδα 959 - ΤΥΠΟΣ ΧΑΛΚΙΔΙΚΗΣ",
    "Όλες οι ειδήσεις – Σελίδα 8711 - economico.gr",
    "Tag: Rizos Resorts - money-tourism.gr",
    "Author: Ένας Συντάκτης - Inbusiness News",
    "Ετικέτα: εξεταστική - καρφιτσα",
    "Κατηγορία: Τοπικά - Σελίδα 4092 - Γεγονότα",
    "Ετικέτες | Φωτοβολταϊκά - energypress.gr",
  ]) {
    assert.equal(isListingTitle(t), true, t);
    assert.equal(isNotArticleTitle("Πηγή χωρίς δικό της κανόνα", t), true, t);
  }
});

test("κατάλογοι: ΔΕΝ κόβονται άρθρα που απλώς μιλούν για αρχεία, ετικέτες ή κατηγορίες", () => {
  for (const t of [
    "Το αρχείο του συγγραφέα στα Γενικά Αρχεία του Κράτους - Reader",
    "Συνελήφθη 52χρονος, βρέθηκαν εκατοντάδες αρχεία - Seleo",
    "Νέα αρχεία από το Πεντάγωνο για τα UFO - Κοινή Γνώμη",
    "Η τέχνη του αρχείου στη συνάντηση \"Art in the Archive\" - Athinorama",
    "Marathon: Το Cryo Archive αποκτά PvE Expeditions - Enternity",
    "TAG GREECE: Νέα πρωτοβουλία του Υπουργείου Τουρισμού - money-tourism.gr",
    "TAG Heuer - Insomnia.gr",
    "Κατηγορία Α΄: Η ΑΕΛ οδηγεί την κούρσα - Kathimerini Cyprus",
    "Κατηγορία για κακούργημα στους δράστες - APE-MPE",
    "Ετικέτα ποιότητας eTwinning στο 4ο Δημοτικό - AgrinioPress",
    "Ετικέτα ελαστικού: Γιατί δεν σου λέει όλη την αλήθεια - Autotriti",
    "Τα 10 βιβλία της χρονιάς, σελίδα προς σελίδα - BookPress",
    "Τι έγραφε για την ΑΕΚ η εφημερίδα στη σελίδα 3 - Gazzetta",
    "",
  ]) assert.equal(isListingTitle(t), false, t);
});

test("κατάλογοι (8207): άρθρο για τα Γενικά Αρχεία ΔΕΝ κόβεται", () => {
  for (const t of ["Νέα ψηφιοποίηση στα Γενικά Αρχεία - ertnews.gr", "Στα Γενικά Αρχεία - ertnews.gr", "Ιστορικά Αρχεία - Reader", "Μια συζήτηση για τα κρατικά αρχεία - Reader"])
    assert.equal(isListingTitle(t), false, t);
});

test("κατάλογοι (8207): άρθρο για τα National Archives ΔΕΝ κόβεται, ούτε μακρύς τίτλος που τελειώνει σε Archives", () => {
  for (const t of ["Trump and the National Archives - Liberal.gr", "National Archives - Liberal.gr", "State Archives - Reuters", "Πώς η Βρετανία άνοιξε τα μυστικά της στα Archives - Liberal.gr"])
    assert.equal(isListingTitle(t), false, t);
  assert.equal(isListingTitle("luxury tourism Mediterranean Archives - money-tourism.gr"), true);
});

test("κατάλογοι: φεύγουν ΠΡΙΝ από την ανάλυση, σε πηγή χωρίς δικό της κανόνα", () => {
  const r = dropByTitleOrMemo("Thesstoday", feed(item("κατανάλωση αλκοόλ Archives - Thesstoday", G("CBMiA")), item("Κανονικό άρθρο για τη Θεσσαλονίκη - Thesstoday", G("CBMiB"))));
  assert.equal(r.dropped, 1);
  assert.equal(r.left, 1);
});

test("χάρτης 8232: το generate-post-pdf.php είναι εκτύπωση του ίδιου άρθρου, όχι άρθρο", () => {
  assert.equal(isNotArticleUrl("Metafores Press", "https://www.metaforespress.gr/generate-post-pdf.php?id=12345"), true);
  assert.equal(isNotArticleUrl("Οποιαδήποτε", "https://example.gr/generate-post-pdf.php?id=1"), true);
  assert.equal(isNotArticleUrl("Metafores Press", "https://www.metaforespress.gr/odikes/arthro-gia-pdf-ekdoseis/"), false);
  const r = dropByUrl("Metafores Press", feed(item("Άρθρο", "https://www.metaforespress.gr/generate-post-pdf.php?id=9"), item("Άρθρο", "https://www.metaforespress.gr/odikes/arthro/")));
  assert.equal(r.dropped, 1);
});
