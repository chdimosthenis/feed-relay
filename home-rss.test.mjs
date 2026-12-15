// Τρέχει χωρίς καμία εξάρτηση:  node --test
//
// Χάρτης 8006: πηγές χωρίς ροή. Ο runner διαβάζει την αρχική τους και φτιάχνει μικρό RSS με την
// ώρα της κάρτας. Τα σχήματα είναι των σωμάτων της 13/12, οι τίτλοι επινοημένοι (δημόσιο repo).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { HOME_READERS, homeToRss, localToUtc } from "./home-rss.mjs";
import { isGoogleNewsPrimary } from "./link-memo.mjs";

const NOW = Date.parse("2026-12-13T22:34:00Z");
const items = (xml) =>
  [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].map(([, b]) => {
    const g = (t) => b.match(new RegExp(`<${t}>([\\s\\S]*?)</${t}>`))?.[1];
    return { title: g("title"), link: g("link"), at: new Date(g("pubDate")).toISOString(), desc: g("description") };
  });

const SW = `<html><body>
<a href="/el/news/proto-arthro" class="big_news news_section"> <div class="img_container"> <img src="/storage/cache/870x490/a.jpg" class="img-fluid" alt="x"> </div> <div class="ttl">Πρώτο &quot;άρθρο&quot; &amp; τιμές</div> <div class="date"><i class="fa-regular fa-clock me-1"></i>13/12/2026 7:24</div> </a>
<li> <a href="/el/news/deutero"> <img src="/storage/b.jpg" class="lpart" alt="y"> <div class="rpart"> <div class="news_ttl basic_display">Δεύτερο άρθρο</div> <div class="news_date display_6"><i></i>13/12/2026 21:05</div> </div> </a> </li>
<li> <a href="/el/news/deutero"><div class="news_ttl">Δεύτερο άρθρο</div><div class="news_date">13/12/2026 21:05</div></a></li>
<a href="/el/news/xoris-ora"><div class="ttl">Κάρτα χωρίς ώρα</div></a>
<a href="/el/news/palio"><div class="ttl">Παλιό άρθρο</div><div class="date">1/12/2026 9:00</div></a>
<a href="/el/events/ekdilosi"><div class="ttl">Εκδήλωση</div><div class="date">13/12/2026 9:00</div></a></body></html>`;

test("Stockwatch: τίτλος, διεύθυνση, εικόνα και ώρα της κάρτας, νεότερο πρώτο", () => {
  const xml = homeToRss("stockwatch", SW, NOW);
  assert.deepEqual(items(xml).map((i) => [i.title, i.link, i.at]), [
    ["Δεύτερο άρθρο", "https://www.stockwatch.com.cy/el/news/deutero", "2026-12-13T19:05:00.000Z"],
    ['Πρώτο "άρθρο" &amp; τιμές', "https://www.stockwatch.com.cy/el/news/proto-arthro", "2026-12-13T05:24:00.000Z"],
  ]);
  assert.match(xml, /<enclosure url="https:\/\/www\.stockwatch\.com\.cy\/storage\/b\.jpg" length="1" type="image\/jpeg"\/>/);
});

const RC = `<html><body>
<a href="https://www.reporter.com.cy/article/1495713"><div class="Slider_image_wrapper__7"><img src="https://www.reporter.com.cy/images/a.jpg" alt="z"/></div><div class="Slider_article__category__T"><span>Police Reporter</span></div><div class="Slider_article__text__S"><p class="Slider_article__date__3" lang="el">21:42 - 13 Δεκεμβριου 2026</p><h2 class="Slider_article__title__k">Τροχαίο στη Λάρνακα</h2><p class="Slider_short_description__Z">Η περίληψη</p></div></a>
<article class="GridList_item__g"><a href="/article/1495623/epanerchetai"><div class="GridList_image__p"><img src="/images/b.jpg" alt="w"/><span class="GridList_category__S">ΠΟΛΙΤΙΚΗ</span></div><div class="GridList_description__K"><h3 class="GridList_title__3">Επανέρχεται το θέμα</h3><p class="GridList_short_description__f">Δεύτερη περίληψη</p><p class="GridList_date__r">16:15 - 13 Δεκεμβριου 2026</p></div></a></article>
<a href="/article/1495715/arithmoi"><h3>Χωρίς ώρα στη μπάρα</h3></a>
<a href="/article/1400000/palio"><h3 class="GridList_title__3">Παλιό</h3><p class="GridList_date__r">11:55 - 06 Ιανουαριου 2026</p></a></body></html>`;

test("Reporter Cyprus: καθαρός τίτλος χωρίς ενότητα και ώρα, περίληψη, ελληνικός μήνας", () => {
  assert.deepEqual(items(homeToRss("reporter", RC, NOW)), [
    { title: "Τροχαίο στη Λάρνακα", link: "https://www.reporter.com.cy/article/1495713", at: "2026-12-13T19:42:00.000Z", desc: "Η περίληψη" },
    { title: "Επανέρχεται το θέμα", link: "https://www.reporter.com.cy/article/1495623/epanerchetai", at: "2026-12-13T14:15:00.000Z", desc: "Δεύτερη περίληψη" },
  ]);
});

// Χάρτης 8106. Σχήμα της αρχικής της 13/12 22:3xZ: εικόνα-σύνδεσμος, ώρα έξω από τον σύνδεσμο,
// τίτλος σε δεύτερο σύνδεσμο· και κάρτα-επικάλυψη όπου ώρα και τίτλος είναι μέσα στον έναν.
const SD = `<html><body>
<div class="card border-0"> <a class="d-flex" href="/mpasket/euroleague/979317/proto-arthro"> <img class="img-fluid" src="https://media.sportdog.gr/storage/photos/a.jpg" alt="Πρώτο άρθρο"/> </a> <div class="card-body"> <small class="smaller"> <span class="fw-600">Euroleague</span> |  13/12 - 19:35 </small> <a class="stretched-link" href="/mpasket/euroleague/979317/proto-arthro"> <h2 class="fw-bold"> Πρώτο &quot;άρθρο&quot; </h2> </a> </div> </div>
<div class="card border-0"> <a class="d-flex" href="/podosfairo/superleague/979335/deutero"> <img src="https://media.sportdog.gr/storage/photos/b.jpg" alt="x"/> </a> <div class="card-body"> <small> |  13/12 - 21:20 </small> <a href="/podosfairo/superleague/979335/deutero"> <h2>Δεύτερο άρθρο</h2> </a> </div> </div>
<article><img src="https://media.sportdog.gr/storage/photos/c.jpg" alt="y"> <a class="hpb-fr-text" href="/podosfairo/superleague/979368/meta-ta-mesanychta"> <small><b>Super League</b> | 14/12 - 00:04</small> <h2 class="font-archivo">Μετά τα μεσάνυχτα</h2> </a></article>
<a href="/blogs/979122/xoris-ora"><h3>Κάρτα χωρίς ώρα</h3></a>
<a href="/matchzone/podosfairo/superleague/72936178/agonas-13-12-2026"><span>Αγώνας</span> 13/12 - 19:00</a>
<a href="/podosfairo/superleague/979000/palio"><small>| 01/12 - 10:00</small><h2>Παλιό</h2></a>
<a href="/podosfairo/superleague/979001/allo">Πρώτος σύνδεσμος</a><a href="/podosfairo/superleague/979002/endiameso"><small>13/12 - 18:00</small><h2>Ενδιάμεσο</h2></a><a href="/podosfairo/superleague/979001/allo"><small>13/12 - 17:00</small></a>
</body></html>`;

test("Sportdog: κάρτα από δύο συνδέσμους, ώρα Ελλάδας χωρίς έτος, όχι αγώνες, όχι παλιά", () => {
  assert.deepEqual(items(homeToRss("sportdog", SD, NOW)).map((i) => [i.title, i.link, i.at]), [
    ["Μετά τα μεσάνυχτα", "https://www.sportdog.gr/podosfairo/superleague/979368/meta-ta-mesanychta", "2026-12-13T22:04:00.000Z"],
    ["Δεύτερο άρθρο", "https://www.sportdog.gr/podosfairo/superleague/979335/deutero", "2026-12-13T19:20:00.000Z"],
    ['Πρώτο "άρθρο"', "https://www.sportdog.gr/mpasket/euroleague/979317/proto-arthro", "2026-12-13T17:35:00.000Z"],
    ["Ενδιάμεσο", "https://www.sportdog.gr/podosfairo/superleague/979002/endiameso", "2026-12-13T16:00:00.000Z"],
  ]);
  // Ο σύνδεσμος που ξαναεμφανίζεται ΜΕΤΑ από άλλο άρθρο δεν παίρνει την ώρα του ενδιάμεσου.
  assert.doesNotMatch(homeToRss("sportdog", SD, NOW), /979001/);
  assert.match(homeToRss("sportdog", SD, NOW), /<enclosure url="https:\/\/media\.sportdog\.gr\/storage\/photos\/a\.jpg"/);
});

test("Sportdog: κάρτα Δεκεμβρίου που διαβάζεται στις 2 Ιανουαρίου είναι του προηγούμενου έτους", () => {
  const jan = Date.parse("2027-01-02T08:00:00Z");
  const one = `<a href="/podosfairo/superleague/990000/palia-xronia"><small>31/12 - 23:30</small><h2>Παραμονή</h2></a>`;
  assert.equal(items(homeToRss("sportdog", one, jan))[0].at, "2026-12-31T21:30:00.000Z");
});

const KC = `<html><body><div class="news-room"><ul class="list">
<li> <a href="/gr/athlitismos/diethni-spor/genika/meta-ta-mesanychta-kypros" target="_self" >Μετά τα μεσάνυχτα Κύπρου<span class="time">00:21</a></span> </li>
<li> <a href="/gr/politiki/xthesino-arthro-tis-politikis" target="_self" >Χθεσινό &laquo;άρθρο&raquo;<span class="time">21:10</a></span> </li>
<li> <a href="/gr/aggelies/theseis-ergasias/1-leykosia/aggelia-ergasias-me-ora" target="_self" >Αγγελία<span class="time">20:00</a></span> </li>
</ul></div>
<h2 class="art-title"><a href="/gr/politiki/arthro-xoris-ora-stin-arxiki" target="_self" >Άρθρο χωρίς ώρα</a></h2>
</body></html>`;

test("Kathimerini Cyprus: μόνο το NEWSROOM, ώρα χωρίς ημέρα, πριν τα μεσάνυχτα = χθες, όχι αγγελίες", () => {
  assert.deepEqual(items(homeToRss("kathimerini", KC, NOW)).map((i) => [i.title, i.link, i.at]), [
    ["Μετά τα μεσάνυχτα Κύπρου", "https://www.kathimerini.com.cy/gr/athlitismos/diethni-spor/genika/meta-ta-mesanychta-kypros", "2026-12-13T22:21:00.000Z"],
    ["Χθεσινό «άρθρο»", "https://www.kathimerini.com.cy/gr/politiki/xthesino-arthro-tis-politikis", "2026-12-13T19:10:00.000Z"],
  ]);
});

test("ώρα Κύπρου: χειμώνα +2, καλοκαίρι +3", () => {
  assert.equal(new Date(localToUtc(2026, 12, 13, 7, 24)).toISOString(), "2026-12-13T05:24:00.000Z");
  assert.equal(new Date(localToUtc(2026, 7, 13, 7, 24)).toISOString(), "2026-07-13T04:24:00.000Z");
});

test("σελίδα που άλλαξε ή τείχος: σφάλμα, ώστε να ανοίξει η εφεδρεία, ποτέ άδεια ροή", () => {
  assert.throws(() => homeToRss("stockwatch", "<html><body>Anubis</body></html>", NOW), /καμία κάρτα/);
  assert.throws(() => homeToRss("stockwatch", SW, NOW + 30 * 86_400_000), /καμία πρόσφατη/);
  assert.throws(() => homeToRss("agnosto", SW, NOW), /άγνωστος αναγνώστης/);
});

test("relay.mjs: ο στόχος με `home` ζητιέται ως html και στέλνεται ως rss", () => {
  const s = readFileSync(new URL("./relay.mjs", import.meta.url), "utf8");
  assert.match(s, /if \(t\.home\) return homeToRss\(t\.home, await fetchPayload\(\{ \.\.\.t, kind: "html" \}\), Date\.now\(\)\);/);
});

// Ο στόχος Google μένει δίπλα ως τη μαρτυρία· βγαίνει με δεύτερο commit. Stockwatch: βγήκε
// (χάρτης 8162, 15/12/2026). Οι υπόλοιπες τον κρατούν.
const GOOGLE_STAYS = new Set(["Reporter Cyprus", "Sportdog", "Kathimerini Cyprus"]);
const ALL = JSON.parse(readFileSync(new URL("./targets.json", import.meta.url), "utf8"));
const HOMES = {
  "Stockwatch": ["stockwatch", "https://www.stockwatch.com.cy/el/home"],
  "Reporter Cyprus": ["reporter", "https://www.reporter.com.cy/"],
  "Sportdog": ["sportdog", "https://www.sportdog.gr/"],
  "Kathimerini Cyprus": ["kathimerini", "https://www.kathimerini.com.cy/gr/"],
};
for (const [source, [home, url]] of Object.entries(HOMES)) {
  test(`${source}: η αρχική είναι στόχος, ${GOOGLE_STAYS.has(source) ? "δίπλα στον στόχο Google" : "χωρίς στόχο Google"}`, () => {
    const own = ALL.filter((t) => t.source === source && !isGoogleNewsPrimary(t));
    assert.deepEqual(own.map((t) => [t.kind, t.home, t.url]), [["rss", home, url]]);
    assert.ok(HOME_READERS[home]);
    assert.equal(ALL.filter((t) => t.source === source && isGoogleNewsPrimary(t)).length, GOOGLE_STAYS.has(source) ? 1 : 0);
  });
}
