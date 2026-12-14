/**
 * Η ΣΤΑΣΗ ΤΗΣ GOOGLE ΙΣΧΥΕΙ ΚΑΙ ΣΤΙΣ ΕΦΕΔΡΙΚΕΣ (χάρτης 8063, 14/12/2026).
 * Στις 10:01Z, με στάση από τις 10:01:33Z, η BusinessNews έκανε άλλες 30 απόπειρες και η
 * KavalaNews 14. Τα δύο τελευταία τεστ τρέχουν ΟΛΟΚΛΗΡΟ το relay.mjs με ψεύτικο δίκτυο.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { RESOLVE_CONCURRENCY, resolveAggregatorLinks } from "./resolve-google.mjs";

const gn = (id) => `https://news.google.com/rss/articles/${id}?oc=5`;
const feed = (n) =>
  `<rss><channel>${Array.from({ length: n }, (_, i) => `<item><title>T${i}</title><link>${gn(`I${i}`)}</link><pubDate>${new Date(Date.UTC(2026, 11, 14, 10) - i * 60_000).toUTCString()}</pubDate></item>`).join("")}</channel></rss>`;
const refuse = () => {
  throw Object.assign(new Error("Google HTTP 429"), { refused: true, status: 429 });
};

test("BusinessNews 10:01Z: μετά την πρώτη άρνηση καμία νέα ερώτηση, ό,τι λύθηκε φεύγει, τα υπόλοιπα μετριούνται", async () => {
  let asked = 0;
  let told = 0;
  const r = await resolveAggregatorLinks(feed(31), {}, () => told++, async (g) => {
    const k = ++asked;
    await new Promise((f) => setImmediate(f));
    if (k > 10) refuse();
    return `https://businessnews.gr/${/articles\/(I\d+)/.exec(g)[1]}`;
  });
  assert.ok(asked <= 10 + RESOLVE_CONCURRENCY, `ρώτησε ${asked}`);
  assert.ok(told >= 1);
  assert.equal(r.resolved, 10);
  assert.equal((r.xml.match(/<item>/g) ?? []).length, 10);
  assert.ok(!r.xml.includes("news.google.com"));
  assert.equal(r.resolved + r.refused + r.notAsked, r.total);
  assert.equal(r.held, 21);
});

test("στάση που ήρθε από αλλού: καμία ερώτηση", async () => {
  const r = await resolveAggregatorLinks(feed(5), {}, () => {}, () => assert.fail("ρώτησε"), () => true);
  assert.deepEqual([r.resolved, r.refused, r.notAsked, r.held], [0, 0, 5, 5]);
});

const TARGETS = JSON.parse(readFileSync(new URL("./targets.json", import.meta.url), "utf8"));
const PUBLISHERS = TARGETS.filter((t) => !String(t.url).includes("news.google.com") && ["rss", "sitemap"].includes(t.kind));

/** Το relay με ψεύτικο δίκτυο: ο εκδότης 403, η Google όπως λέει το `google`. */
function run(only, google) {
  const dir = mkdtempSync(join(tmpdir(), "fallback-stop-"));
  try {
    const log = join(dir, "calls.json");
    const stub = join(dir, "stub.mjs");
    writeFileSync(
      stub,
      `import { writeFileSync } from "node:fs";
const calls = []; const feed = ${JSON.stringify(feed(30))}; const mode = ${JSON.stringify(google)};
globalThis.fetch = async (u, o) => {
  u = String(u);
  const kind = u.startsWith("http://worker.test") ? new URL(u).pathname : u.includes("news.google.com/rss/search") ? "search" : u.includes("news.google.com") ? "resolve" : "publisher";
  calls.push({ kind, body: kind.startsWith("/") ? JSON.parse(o.body) : u });
  writeFileSync(${JSON.stringify(log)}, JSON.stringify(calls));
  if (kind === "/relay-refusal") return Response.json({ then: "aggregator", reason: "τεστ" });
  if (kind === "/known-urls") return Response.json({ known: [] });
  if (kind.startsWith("/")) return new Response("ok");
  if (kind === "publisher") return new Response("", { status: 403 });
  if (kind === "search" && mode === "resolve429") return new Response(feed);
  return new Response("", { status: 429 });
};`,
    );
    const r = spawnSync(process.execPath, ["--import", pathToFileURL(stub).href, fileURLToPath(new URL("./relay.mjs", import.meta.url))], {
      cwd: dir,
      encoding: "utf8",
      timeout: 60_000,
      env: { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, FETCHER_URL: "http://worker.test", FETCHER_SECRET: "x", RELAY_ONLY: only, GN_WAVE_PAUSE_MS: "0" },
    });
    return { out: r.stdout + r.stderr, calls: JSON.parse(readFileSync(log, "utf8")) };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
const of = (r, kind) => r.calls.filter((c) => c.kind === kind);

test("ολόκληρο run: η Google αρνήθηκε στους κύριους στόχους → καμία εφεδρική δεν ρωτά ούτε ροή ούτε ανάλυση", () => {
  const r = run("", "all429");
  const last = r.calls.findIndex((c) => c.kind === "publisher");
  assert.ok(last > 0 && PUBLISHERS.length > 50, r.out);
  assert.equal(r.calls.slice(last).filter((c) => c.kind === "search" || c.kind === "resolve").length, 0, r.out);
  assert.ok(r.out.includes("✗ BusinessNews (rss): publisher HTTP 403 → η Google είναι σε στάση"), r.out);
  // Η άρνηση του εκδότη έφτασε στον Worker, και κανένα άδειο φορτίο δεν στάλθηκε.
  assert.equal(of(r, "/relay-refusal").find((c) => c.body.source === "BusinessNews").body.refusalStatus, 403);
  assert.equal(of(r, "/ingest-external").length, 0);
  assert.match(r.out, /εφεδρικές μετά τη στάση: χωρίς απάντηση \d+ πηγές \([^)]*BusinessNews/);
});

test("ολόκληρο run: άρνηση στην πρώτη ανάλυση της εφεδρικής → το πολύ τα ήδη στον αέρα, τίποτα άδειο, μετριούνται", () => {
  const r = run("BusinessNews", "resolve429");
  assert.equal(of(r, "search").length, 1, r.out);
  assert.ok(of(r, "resolve").length <= RESOLVE_CONCURRENCY, `${of(r, "resolve").length}`);
  assert.equal(of(r, "/ingest-external").length, 0);
  assert.ok(r.out.includes("✗ BusinessNews (rss): publisher HTTP 403 → στάση της Google πριν λυθεί κάτι, 30 σε αναμονή"), r.out);
  assert.ok(r.out.includes("30 διευθύνσεις σε αναμονή για το επόμενο run"), r.out);
});
