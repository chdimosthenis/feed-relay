// ── ΑΡΧΙΚΗ ΣΕΛΙΔΑ → ΜΙΚΡΟ RSS, ΣΤΟΝ RUNNER (tokastoraki, χάρτης 8006, 14/12/2026) ──
//
// Για εκδότη που ανοίγει με έντιμο όνομα αλλά δεν έχει ροή. Η ανάλυση γίνεται εδώ, όχι στον
// Worker: η αρχική της Stockwatch είναι 1,63 MB, και ο Worker έτσι κι αλλιώς βάζει στις αρχικές
// ώρα από τη ΘΕΣΗ. Εδώ διαβάζεται η ώρα της ΚΑΡΤΑΣ, και φεύγει ένα συνηθισμένο `rss`.
//
// ⛔ ΠΟΤΕ ΑΔΕΙΑ ΡΟΗ. Αν η σελίδα αλλάξει σχήμα ή μπει τείχος, πετιέται σφάλμα, και ο στόχος
// περνά στην εφεδρεία Google όπως κάθε άρνηση (prepareOne). Κάρτα χωρίς ώρα δεν στέλνεται.

/** Πόσο πίσω κοιτά: οι αρχικές κρατούν κάρτες μηνών. */
export const HOME_WINDOW_MS = 72 * 3_600_000;
export const HOME_MAX_ITEMS = 30;

const NAMED = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", laquo: "«", raquo: "»", ndash: "–", mdash: "—", hellip: "…", euro: "€", lsquo: "‘", rsquo: "’", ldquo: "“", rdquo: "”" };
const text = (s) =>
  String(s ?? "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&([a-z]+);/gi, (m, n) => NAMED[n.toLowerCase()] ?? m)
    .replace(/\s+/g, " ")
    .trim();
const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const escAttr = (s) => esc(s).replace(/"/g, "&quot;");

const CLOCK = new Intl.DateTimeFormat("en-US", {
  timeZone: "Asia/Nicosia", hourCycle: "h23",
  year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit",
});
const offset = (t) => {
  const p = Object.fromEntries(CLOCK.formatToParts(new Date(t)).map((x) => [x.type, Number(x.value)]));
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute) - Math.floor(t / 60_000) * 60_000;
};
/** Ρολόι Κύπρου → στιγμή UTC. Δύο περάσματα, για τις ημέρες αλλαγής ώρας. */
export function localToUtc(y, mo, d, h, mi) {
  const wall = Date.UTC(y, mo - 1, d, h, mi);
  return wall - offset(wall - offset(wall));
}

const MONTHS = ["ιαν", "φεβ", "μαρ", "απρ", "μαι", "ιουν", "ιουλ", "αυγ", "σεπ", "οκτ", "νοε", "δεκ"];
const month = (name) => {
  const flat = name.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  return MONTHS.findIndex((m) => flat.startsWith(m)) + 1;
};

/** Ανά αναγνώστη: βάση, ποιοι σύνδεσμοι είναι άρθρα, και πώς βγαίνουν τίτλος, ώρα, περίληψη. */
export const HOME_READERS = {
  stockwatch: {
    base: "https://www.stockwatch.com.cy",
    link: /^\/el\/news\/[^/?#]+$/,
    title: /<div class="(?:news_)?ttl[^"]*">([\s\S]*?)<\/div>/,
    when(card) {
      const m = /(\d{1,2})\/(\d{1,2})\/(\d{4})\s+(\d{1,2}):(\d{2})/.exec(card);
      return m && localToUtc(+m[3], +m[2], +m[1], +m[4], +m[5]);
    },
  },
  reporter: {
    base: "https://www.reporter.com.cy",
    link: /^\/article\/\d+(?:\/[^?#]*)?$/,
    // Τα ονόματα κλάσεων έχουν τυχαία κατάληξη ανά έκδοση της σελίδας· σταθερό είναι το «title__».
    title: /<h[1-6][^>]*class="[^"]*title__[^"]*"[^>]*>([\s\S]*?)<\/h[1-6]>/,
    summary: /<p[^>]*class="[^"]*short_description__[^"]*"[^>]*>([\s\S]*?)<\/p>/,
    when(card) {
      const m = /(\d{1,2}):(\d{2})\s*-\s*(\d{1,2})\s+([^\s\d<]+)\s+(\d{4})/.exec(card);
      const mo = m ? month(m[4]) : 0;
      return mo ? localToUtc(+m[5], mo, +m[3], +m[1], +m[2]) : null;
    },
  },
};

export function homeToRss(reader, html, nowMs) {
  const r = HOME_READERS[reader];
  if (!r) throw new Error(`άγνωστος αναγνώστης αρχικής: ${reader}`);
  const host = new URL(r.base).hostname;
  const cards = new Map();
  for (const [, href, card] of html.matchAll(/<a\b[^>]*?\bhref="([^"#]+)"[^>]*>([\s\S]*?)<\/a>/gi)) {
    let u;
    try {
      u = new URL(text(href), r.base);
    } catch {
      continue;
    }
    if (u.hostname !== host || !r.link.test(u.pathname)) continue;
    const title = text(r.title.exec(card)?.[1]);
    const at = r.when(card);
    if (!title || !at || cards.has(u.href)) continue;
    const img = /<img\b[^>]*?\bsrc="([^"]+)"/i.exec(card)?.[1];
    cards.set(u.href, { title, at, url: u.href, summary: text(r.summary?.exec(card)?.[1]), image: img ? new URL(text(img), r.base).href : null });
  }
  if (cards.size === 0) throw new Error(`αρχική ${reader}: καμία κάρτα άρθρου με τίτλο και ώρα`);
  const items = [...cards.values()]
    .filter((c) => nowMs - c.at <= HOME_WINDOW_MS)
    .sort((a, b) => b.at - a.at)
    .slice(0, HOME_MAX_ITEMS);
  if (items.length === 0) throw new Error(`αρχική ${reader}: ${cards.size} κάρτες, καμία πρόσφατη`);
  return (
    `<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0"><channel><title>${esc(host)}</title><link>${r.base}</link>\n` +
    items
      .map(
        (c) =>
          `<item><title>${esc(c.title)}</title><link>${esc(c.url)}</link>` +
          (c.summary ? `<description>${esc(c.summary)}</description>` : "") +
          `<pubDate>${new Date(c.at).toUTCString()}</pubDate>` +
          (c.image ? `<enclosure url="${escAttr(c.image)}" length="1" type="image/jpeg"/>` : "") +
          `</item>`,
      )
      .join("\n") +
    `\n</channel></rss>`
  );
}
