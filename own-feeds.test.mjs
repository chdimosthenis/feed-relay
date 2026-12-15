// Τρέχει χωρίς καμία εξάρτηση:  node --test
//
// Χάρτης 7999: πηγές που περνούν από το Google News στη δική τους ροή. Για 24 ώρες ο
// στόχος Google ΜΕΝΕΙ δίπλα στη ροή· βγαίνει με δεύτερο commit, αφού μαρτυρηθεί ότι
// μπαίνουν άρθρα. Τότε αλλάζει και το `GOOGLE_STAYS`. Κανένα αίτημα δικτύου εδώ.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { isGoogleNewsPrimary } from "./link-memo.mjs";
import { fairOrder } from "./fair-order.mjs";

const ALL = JSON.parse(readFileSync(new URL("./targets.json", import.meta.url), "utf8"));
const OWN = {
  "iatronet": "https://www.iatronet.gr/rss.xml",
  "Economy Today": "https://economytoday.sigmalive.com/rss.xml",
  "WorldEnergyNews": "https://www.worldenergynews.gr/rss",
};
// WorldEnergyNews: αντικατάσταση, όχι 24ωρο μαζί (χάρτης 8006). iatronet και Economy Today:
// ο στόχος Google βγήκε με το δεύτερο commit (χάρτης 8162, 15/12/2026).
const GOOGLE_STAYS = new Set();

for (const [source, url] of Object.entries(OWN)) {
  test(`${source}: η δική του ροή είναι στόχος, εκτός ταβανιού Google`, () => {
    const own = ALL.filter((t) => t.source === source && !isGoogleNewsPrimary(t));
    assert.equal(own.length, 1);
    assert.equal(own[0].url, url);
    assert.equal(own[0].kind, "rss");
    assert.equal(own[0].wideUrl, undefined);
  });
  test(`${source}: ο στόχος Google ${GOOGLE_STAYS.has(source) ? "μένει" : "βγήκε"}`, () => {
    const gn = ALL.filter((t) => t.source === source && isGoogleNewsPrimary(t));
    assert.equal(gn.length, GOOGLE_STAYS.has(source) ? 1 : 0);
  });
}

test("κάθε στόχος τρέχει μία φορά ανά run, και με δύο πόρτες στο ίδιο όνομα", () => {
  const out = fairOrder(ALL, 7);
  assert.equal(out.length, ALL.length);
  assert.equal(new Set(out).size, ALL.length);
});
