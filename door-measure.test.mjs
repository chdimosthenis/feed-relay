import { test } from "node:test";
import assert from "node:assert/strict";
import { SITES, measure, pickRoot } from "./door-measure.mjs";

const run = async (site, map) => {
  const seen = [];
  const fetchImpl = async (u) => { seen.push(u); const v = map[u] ?? [404, ""]; return new Response(v[1], { status: v[0] }); };
  return { r: await measure(site, { fetchImpl, sleep: async () => {} }), seen };
};
const H = "www.a.gr", B = `https://${H}`;

test("δηλωμένο ευρετήριο, ποτέ πάνω από 2 αιτήματα", async () => {
  const { seen } = await run({ source: "A", host: H }, { [`${B}/robots.txt`]: [200, `Sitemap: ${B}/news.xml\nSitemap: ${B}/sitemap_index.xml`], [`${B}/sitemap_index.xml`]: [200, "<sitemapindex><sitemap><loc>x</loc></sitemap></sitemapindex>"] });
  assert.deepEqual(seen, [`${B}/robots.txt`, `${B}/sitemap_index.xml`]);
});
test("403 στο robots: κανένα δεύτερο αίτημα", async () => {
  const { r, seen } = await run({ source: "A", host: H }, { [`${B}/robots.txt`]: [403, ""] });
  assert.equal(seen.length, 1);
  assert.match(r.st.stopped, /403/);
});
test("χωρίς δήλωση ή με ξένο host: /sitemap.xml της πηγής", () => {
  assert.equal(pickRoot(["https://cdn.b.gr/s.xml"], H), `${B}/sitemap.xml`);
});
test("γνωστή πόρτα: ευρετήριο μηνών και το παιδί του Δεκεμβρίου", async () => {
  const { seen } = await run({ source: "A", host: H, known: "/m.xml" }, { [`${B}/m.xml`]: [200, ["2026-11", "2026-12"].map((m) => `<sitemap><loc>${B}/s-${m}.xml</loc></sitemap>`).join("")] });
  assert.deepEqual(seen, [`${B}/m.xml`, `${B}/s-2026-12.xml`]);
});
test("κανένας από όσους μας αρνούνται ή περιμένουν απόφαση", () => {
  const no = /athinorama|womenonly|energypress|karfitsa|autotriti|insomnia|amna|koinignomi|liberal|athina984|allaboutaris|googlareis|trikalaopinion/;
  assert.ok(SITES.every((s) => !no.test(s.host)));
});
