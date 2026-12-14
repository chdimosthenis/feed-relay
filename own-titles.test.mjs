import { test } from "node:test";
import assert from "node:assert/strict";
import { OWN_TTL_MS, dropOwn, isOwn, normTitle, pruneOwn, purgeOwn, rememberOwn } from "./own-titles.mjs";

const T0 = Date.parse("2026-12-14T10:00:00Z");
const at = (min) => new Date(T0 + min * 60_000).toUTCString();
const item = (t, min, cdata = false) => `<item><title>${cdata ? `<![CDATA[${t}]]>` : t}</title><link>https://x.gr/${min}</link><pubDate>${at(min)}</pubDate></item>`;
const rss = (...i) => `<rss><channel>${i.join("")}</channel></rss>`;
const A = "ΕΛΣΤΑΤ: Αύξηση 1,6% της δύναμης του «εμπορικού στόλου»";

test("ίδιος τίτλος και ώρα: άλλα εισαγωγικά, οντότητες και κατάληξη της Google δεν εμποδίζουν", () => {
  const m = {};
  rememberOwn(m, "S", "rss", rss(item(A, 0, true)));
  assert.equal(isOwn(m, "S", "ΕΛΣΤΑΤ: Αύξηση 1,6% της δύναμης του &quot;εμπορικού στόλου&quot; - BusinessNews.gr", T0 + 4 * 60_000), true);
  assert.equal(normTitle("G20: &amp;#8216;Έκτακτη&#8217; σύνοδος"), normTitle("G20: ‘Έκτακτη’ σύνοδος"));
});

test("σε αμφιβολία ΔΕΝ κόβεται: άλλη πηγή, άλλη ώρα (καθημερινή στήλη), σύντομος τίτλος, χωρίς ημερομηνία, άλλα λόγια", () => {
  const m = {};
  rememberOwn(m, "S", "rss", rss(item("Το πρωτοσέλιδο της ημέρας", 0), item("Καιρός", 0), item(A, 0)));
  assert.equal(isOwn(m, "B", `${A} - x`, T0), false);
  assert.equal(isOwn(m, "S", "Το πρωτοσέλιδο της ημέρας - x.gr", T0 + 24 * 3_600_000), false);
  assert.equal(isOwn(m, "S", "Καιρός - x.gr", T0), false);
  assert.equal(isOwn(m, "S", `${A} - x`, NaN), false);
  assert.equal(isOwn(m, "S", `${A} τον Οκτώβριο - x`, T0), false);
  assert.equal(isOwn({}, "S", `${A} - x`, T0), false);
});

test("μόνο τα 25 νεότερα της ροής (τόσα κρατά ο Worker), και χάρτης ειδήσεων", () => {
  const m = {};
  rememberOwn(m, "S", "rss", rss(...Array.from({ length: 40 }, (_, i) => item(`Μεγάλος τίτλος αριθμός ${i}`, -i))));
  assert.equal(Object.keys(m.own.S).length, 25);
  assert.equal(isOwn(m, "S", "Μεγάλος τίτλος αριθμός 24 - x", T0 - 24 * 60_000), true);
  assert.equal(isOwn(m, "S", "Μεγάλος τίτλος αριθμός 25 - x", T0 - 25 * 60_000), false);
  rememberOwn(m, "N", "sitemap", `<urlset><url><loc>https://n.gr/1</loc><news:news><news:publication_date>2026-12-14T12:00:00+02:00</news:publication_date><news:title>${A}</news:title></news:news></url></urlset>`);
  assert.equal(isOwn(m, "N", `${A} - n.gr`, T0), true);
  rememberOwn(m, "H", "html", "<html><title>Μια ολόκληρη σελίδα εκδότη</title></html>");
  assert.deepEqual(m.own.H, {});
});

test("φορτίο και ουρά: βγαίνουν μόνο τα δικά μας, και τα αποτυπώματα λήγουν στις 72 ώρες", () => {
  const m = {};
  rememberOwn(m, "S", "rss", rss(item(A, 0)));
  const r = dropOwn(m, "S", rss(item(`${A} - x`, 1), item("Ένα άλλο νέο άρθρο - x", 1)));
  assert.equal(r.own, 1);
  assert.ok(!r.xml.includes("ΕΛΣΤΑΤ") && r.xml.includes("Ένα άλλο"));
  const rec = { v: 1, pending: { S: { a: { title: `${A} - x`, pub: T0 }, b: { title: "Ένα άλλο νέο άρθρο - x", pub: T0 } } }, dropped: { S: { c: { title: `${A} - x`, pub: T0 }, d: { title: `${A} - x`, pub: null } } } };
  assert.equal(purgeOwn(m, rec), 2);
  assert.deepEqual([Object.keys(rec.pending.S), Object.keys(rec.dropped.S)], [["b"], ["d"]]);
  pruneOwn(m, T0 + OWN_TTL_MS);
  assert.equal(Object.keys(m.own.S).length, 1);
  pruneOwn(m, T0 + OWN_TTL_MS + 60_000);
  assert.deepEqual(m.own, {});
});
