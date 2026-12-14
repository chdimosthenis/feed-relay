import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// Χάρτης 8042: στο Insomnia το ερώτημα δεν ζητά αγγελίες και φόρουμ. Ίδιο κείμενο με το
// googleNewsSiteUrl (lib/google-news-query.ts) του tokastoraki. Ίδιος αριθμός ερωτημάτων.
const NOT = " -site:insomnia.gr/classifieds -site:insomnia.gr/forums";

test("ο στόχος του Insomnia έχει τις εξαιρέσεις, και κανένας άλλος", () => {
  const t = JSON.parse(readFileSync(new URL("./targets.json", import.meta.url), "utf8"));
  const q = (u) => new URL(u).searchParams.get("q");
  const ins = t.filter((x) => x.source === "Insomnia");
  assert.equal(ins.length, 1);
  assert.equal(q(ins[0].url), `site:insomnia.gr${NOT} when:1d`);
  assert.equal(q(ins[0].wideUrl), `site:insomnia.gr${NOT} when:7d`);
  for (const x of t)
    if (x.source !== "Insomnia" && x.url.startsWith("https://news.google.com/")) assert.ok(!q(x.url).includes("-site:"), x.source);
});

test("η εφεδρική του relay.mjs γράφει το ίδιο ερώτημα", () => {
  const src = readFileSync(new URL("./relay.mjs", import.meta.url), "utf8");
  const fn = src.slice(src.indexOf("function aggregatorUrl("), src.indexOf("\n}", src.indexOf("function aggregatorUrl(")) + 2);
  const make = new Function(`${fn}; return aggregatorUrl;`)();
  const q = (r) => new URL(make(r)).searchParams.get("q");
  assert.equal(q("https://insomnia.gr"), `site:insomnia.gr${NOT} when:1d`);
  assert.equal(q("https://basketnews.com/gr"), "site:basketnews.com/gr when:1d");
});
