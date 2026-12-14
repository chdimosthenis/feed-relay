import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DROPPED_TTL_MS, loadDropped, noteSource, saveDropped } from "./gn-dropped.mjs";
import { memoKey } from "./link-memo.mjs";

const L = (n) => `https://news.google.com/rss/articles/${n}?oc=5`;
const T0 = Date.parse("2026-12-12T10:00:00Z");
const feed = (ids) =>
  `<rss>${ids.map((n) => `<item><title>Τίτλος ${n}</title><link>${L(n)}</link><pubDate>${new Date(T0 + n * 60000).toUTCString()}</pubDate></item>`).join("")}</rss>`;
const range = (a, b) => Array.from({ length: b - a }, (_, i) => a + i);
const fresh = () => loadDropped(join(tmpdir(), "δεν-υπάρχει.json"));

test("άρθρο που βγαίνει από τα 25 χωρίς ανάλυση γράφεται με τίτλο και σύνδεσμο", () => {
  const s = fresh();
  noteSource(s, "X", feed(range(1, 26)), {}, T0);
  assert.equal(Object.keys(s.pending.X).length, 25);
  noteSource(s, "X", feed(range(1, 28)), {}, T0 + 1000);
  const d = Object.values(s.dropped.X);
  assert.deepEqual(d.map((x) => x.title).sort(), ["Τίτλος 1", "Τίτλος 2"]);
  assert.equal(d.find((x) => x.title === "Τίτλος 1").link, L(1));
});

test("όσα αναλύθηκαν δεν γράφονται ποτέ ως χαμένα", () => {
  const s = fresh();
  noteSource(s, "X", feed([1]), {}, T0);
  noteSource(s, "X", feed(range(2, 27)), { [memoKey(L(1))]: ["https://x.gr/1", 1] }, T0 + 1);
  assert.deepEqual(s.dropped.X, {});
});

test("άρθρο που ξαναφαίνεται στο παράθυρο βγαίνει από τα χαμένα", () => {
  const s = fresh();
  noteSource(s, "X", feed([1]), {}, T0);
  noteSource(s, "X", feed([2]), {}, T0 + 1);
  assert.equal(Object.keys(s.dropped.X).length, 1);
  noteSource(s, "X", feed([1, 2]), {}, T0 + 2);
  assert.deepEqual(s.dropped.X, {});
});

test("αποθήκευση: πλήθη, 14 ημέρες, πίσω ίδιο", () => {
  const s = fresh();
  noteSource(s, "X", feed([1]), {}, T0);
  noteSource(s, "X", feed([2]), {}, T0 + 1);
  const p = join(mkdtempSync(join(tmpdir(), "gnd-")), "d.json");
  assert.deepEqual(saveDropped(p, s, T0 + 2), { pending: 1, dropped: 1, new24h: 1 });
  assert.deepEqual(loadDropped(p), s);
  assert.equal(saveDropped(p, s, T0 + DROPPED_TTL_MS + 5).dropped, 0);
});

test("⛔ δημόσιο αποθετήριο: το relay.mjs τυπώνει μόνο πλήθη των χαμένων", () => {
  const src = readFileSync(new URL("./relay.mjs", import.meta.url), "utf8");
  const logs = src.split("\n").filter((l) => /gnDropped|droppedCounts/.test(l) && /console|log/.test(l));
  for (const l of logs) assert.doesNotMatch(l, /\.title|\.link|JSON\.stringify/);
  assert.match(src, /χωρίς ανάλυση εκτός παραθύρου/);
});

test("τίτλος που δεν είναι άρθρο δεν μένει ούτε μπαίνει στην ουρά (χάρτης 8083): ούτε στη φόρτωση ούτε όταν βγει από το παράθυρο", () => {
  const dir = mkdtempSync(join(tmpdir(), "gn-dropped-titles-"));
  const p = join(dir, "gn-dropped.json");
  const e = (title) => ({ title, link: "https://news.google.com/rss/articles/x", pub: 1, since: 1, at: Date.now() });
  const good = "Ξανά αποκλεισμοί στο Xbox - Insomnia.gr";
  writeFileSync(p, JSON.stringify({ v: 1, pending: { Insomnia: { k1: e("- Insomnia.gr"), k2: e("8 - Insomnia.gr"), k3: e(good) } }, dropped: { Insomnia: { a: e("- Insomnia.gr"), b: e(good) }, Gavros: { c: e("- gavros.gr") } } }));
  const s = loadDropped(p);
  rmSync(dir, { recursive: true, force: true });
  assert.deepEqual(Object.keys(s.dropped.Insomnia), ["b"]);
  assert.deepEqual(Object.keys(s.dropped.Gavros), ["c"]);
  noteSource(s, "Insomnia", "<rss><channel></channel></rss>", {}, Date.now());
  assert.deepEqual(Object.keys(s.dropped.Insomnia).sort(), ["b", "k3"]);
  assert.deepEqual(s.pending.Insomnia, {});
});
