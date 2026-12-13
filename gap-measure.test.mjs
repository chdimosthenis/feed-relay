import test from "node:test";
import assert from "node:assert/strict";
import { ALLOWED, plan, run, parseBody } from "./gap-measure.mjs";

const steps = plan("liberal.gr", ["2026-12-08", "2026-12-11"], "2026-12-04", "2026-12-13");
const reply = (status, body = "") => ({ status, text: async () => body });

test("5 αιτήματα, κανένα στον εκδότη", () => {
  assert.equal(steps.length, 5);
  for (const s of steps) assert.ok(ALLOWED.includes(new URL(s.url).hostname));
  assert.match(decodeURIComponent(steps[1].url), /after:2026-12-08 before:2026-12-09/);
});
test("ξένος host: σφάλμα πριν από κάθε κλήση", async () => {
  let n = 0;
  await assert.rejects(run([{ road: "ia", url: "https://www.liberal.gr/" }], { fetchImpl: async () => (n++, reply(200)), pause: 0 }));
  assert.equal(n, 0);
});
test("429: στάση μόνο για τον δρόμο, καμία επανάληψη", async () => {
  const asked = [];
  const out = await run(steps, { pause: 0, fetchImpl: async (u) => (asked.push(new URL(u).hostname), reply(u.includes("gdelt") ? 429 : 200, u.includes("archive") ? "[]" : "")) });
  assert.equal(asked.filter((h) => h.includes("gdelt")).length, 1);
  assert.equal(asked.length, 4);
  assert.equal(out[2].skipped, "στάση 429");
});
test("ανάλυση GDELT και CDX", () => {
  assert.equal(parseBody("gdelt", '{"articles":[{"url":"u","title":"τ","seendate":"20261208T101500Z"}]}')[0].url, "u");
  assert.equal(parseBody("ia", '[["timestamp","original","statuscode","mimetype"],["20261208","u","200","text/html"]]').length, 1);
  assert.deepEqual(parseBody("gdelt", ""), []);
});
