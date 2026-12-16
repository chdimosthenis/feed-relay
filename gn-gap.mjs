/**
 * ΤΑ ΧΑΜΕΝΑ ΤΩΝ ΠΕΝΤΕ (χάρτης GO 7969, 13/12/2026· ΧΕΙΡΙΣΤΗΣ «ναι, προχώρα και με τα χαμένα»).
 *
 * Οι εκδότες μάς αρνούνταν πριν περάσουν στο Google News (7962). Ό,τι έχει το Google για
 * εκείνες τις ημέρες έρχεται με ΕΝΑ ερώτημα ανά πηγή και ημέρα, και κρατιέται στο gn-gap.json.
 *
 * ⛔ Η ΖΩΝΤΑΝΗ ΥΛΗ ΠΡΟΗΓΕΙΤΑΙ: τρέχει ΜΟΝΟ στο τέλος κανονικού run, μόνο αν το Google δεν
 * αρνήθηκε τίποτα σε αυτό το run και τίποτα ζωντανό δεν έμεινε έξω λόγω ταβανιού, και μόνο με
 * ό,τι περίσσεψε από το κοινό ταβάνι. Πρώτη άρνηση = στάση. ΠΟΤΕ σε δικό του run: θα έβρισκε
 * δεύτερο όριο στο Google, δηλαδή παράκαμψη.
 * ⛔ Κανένα αίτημα στον εκδότη. ⛔ ΔΗΜΟΣΙΟ αποθετήριο: στο log μόνο πλήθη.
 */
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { isLateTitle, memoKey } from "./link-memo.mjs";

const DAY = 86_400_000;
/** Ο fetcher κρατά τα 25 νεότερα ενός φορτίου. */
export const BATCH = 25;

/** Το κενό κάθε πηγής: από το τελευταίο άρθρο της στη D1 (χάρτης 7963)· `to` = πού έπιασε η ζωντανή λωρίδα. */
export const GAPS = {
  "Liberal.gr": { domain: "liberal.gr", from: "2026-12-09T18:08:00Z", to: "2026-12-13T10:48:00Z" },
  "Athina 9.84": { domain: "athina984.gr", from: "2026-12-04T17:41:00Z" },
  "All About Aris": { domain: "allaboutaris.gr", from: "2026-12-07T20:41:00Z" },
  "Googlareis": { domain: "googlareis.gr", from: "2026-12-07T20:41:00Z" },
  "trikalaopinion.gr": { domain: "trikalaopinion.gr", from: "2026-12-13T07:47:00Z" },
};

/** «Πηγή|ΕΕΕΕ-ΜΜ-ΗΗ, …» με τη σειρά που ρωτιούνται. Άγνωστη πηγή ή ημέρα = σφάλμα. */
export function parsePlan(text) {
  return String(text ?? "").split(",").map((s) => s.trim()).filter(Boolean).map((s) => {
    const [source, day] = s.split("|").map((x) => x.trim());
    if (!GAPS[source] || !/^\d{4}-\d\d-\d\d$/.test(day ?? "")) throw new Error(`gn-gap: άκυρο «${s}»`);
    return { source, day, key: `${source}|${day}` };
  });
}

/** Η «ημέρα» του Google είναι 08:00Z ως 08:00Z (ώρα Ειρηνικού, μετρημένο 13/12). */
export function dayUrl({ source, day }) {
  const next = new Date(Date.parse(`${day}T00:00:00Z`) + DAY).toISOString().slice(0, 10);
  const q = encodeURIComponent(`site:${GAPS[source].domain} after:${day} before:${next}`);
  return `https://news.google.com/rss/search?q=${q}&hl=el&gl=GR&ceid=GR:el`;
}

const tag = (b, n) => (b.match(new RegExp(`<${n}(?:\\s[^>]*)?>([\\s\\S]*?)</${n}>`, "i")) ?? [])[1]?.trim() ?? "";
/** Ο τίτλος χωρίς την κατάληξη « - Πηγή» του Google. */
const bare = (t) => t.replace(/\s+-\s+[^-]*$/, "");
const titleKey = (t) =>
  createHash("sha1").update(bare(t).normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim()).digest("base64url");
/** Κατάλογοι και σελίδες που δεν είναι άρθρα, από τη διεύθυνση του εκδότη. */
const NOT_ARTICLE = /\/(?:etiketes|katigories|arthrografoi|tags?|category|author|search|page|live-stock-market|[a-z]+-feed(?:-page)?)(?:\/|$)/i;
export function isArticleUrl(url, source) {
  try {
    const u = new URL(url);
    const h = u.hostname.replace(/^www\./, "").toLowerCase();
    return h === GAPS[source].domain && u.pathname.length > 1 && !NOT_ARTICLE.test(u.pathname);
  } catch {
    return false;
  }
}

export function loadGap(path) {
  try {
    const s = JSON.parse(readFileSync(path, "utf8"));
    if (s?.v === 1 && s.asked && Array.isArray(s.queue) && s.titles) return s;
  } catch {
    // πρώτη φορά ή χαλασμένο αρχείο
  }
  return { v: 1, asked: {}, queue: [], titles: {}, sent: 0 };
}
export const saveGap = (path, s) => writeFileSync(path, JSON.stringify(s));

/** Βάζει στην ουρά όσα είναι του εκδότη, μέσα στο κενό, όχι γνωστά. Τίτλοι με όλα κεφαλαία
 * πάνε στο τέλος (isLateTitle). Γυρίζει πλήθη. */
export function enqueue(state, item, xml, memoEntries = {}) {
  const g = GAPS[item.source];
  const lo = Date.parse(g.from);
  const hi = g.to ? Date.parse(g.to) : Infinity;
  const seen = (state.titles[item.source] ??= {});
  const c = { items: 0, queued: 0, late: 0, outside: 0, known: 0 };
  for (const b of xml.match(/<item\b[\s\S]*?<\/item>/gi) ?? []) {
    c.items++;
    const link = tag(b, "link");
    const title = tag(b, "title");
    const at = Date.parse(tag(b, "pubDate"));
    const src = (b.match(/<source[^>]*\burl="([^"]+)"/i) ?? [])[1] ?? "";
    let host = "";
    try {
      host = new URL(src).hostname.replace(/^www\./, "").toLowerCase();
    } catch {
      // χωρίς προέλευση δεν μπαίνει
    }
    if (!/^https:\/\/news\.google\.com\/rss\/articles\//.test(link) || host !== g.domain || !(at > lo && at < hi)) c.outside++;
    else if (memoEntries[memoKey(link)] || seen[titleKey(title)]) c.known++;
    else {
      seen[titleKey(title)] = 1;
      const late = isLateTitle(item.source, title);
      state.queue.push({ s: item.source, t: title, l: link, at, ...(late ? { late: 1 } : {}) });
      c.queued++;
      if (late) c.late++;
    }
  }
  return c;
}

/** Φορτίο RSS με τη διεύθυνση του εκδότη και την ημερομηνία του Google· χωρίς περίληψη. Τίτλοι ήδη σε μορφή XML. */
const esc = (u) => u.replace(/&/g, "&amp;").replace(/</g, "&lt;");
/** `g` (χάρτης 8183): ο σύνδεσμος Google όπως ήρθε στο XML, ήδη σε μορφή XML. */
export const payloadOf = (items) =>
  `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>gap</title>${items
    .map((i) => `<item><title>${i.t}</title><link>${esc(i.u)}</link><pubDate>${new Date(i.at).toUTCString()}</pubDate>${i.g ? `<gn>${i.g}</gn>` : ""}</item>`)
    .join("")}</channel></rss>`;

/**
 * @param ctx  το πλαίσιο του ζωντανού run (newRunContext): άρνηση, ταβάνι, τι έμεινε
 * @param ask  (url) → xml· πετά {refused:true} σε 429/503
 * @param resolve (link) → διεύθυνση εκδότη ή null· πετά {refused:true}
 * @param post (source, payload) → αποστολή στον fetcher
 */
export async function runGap({ state, plan, perRun, maxTotal, ctx, memo, today, ask, resolve, post, deadline = Infinity }) {
  const r = { ran: false, why: "", asked: "", calls: 0, resolved: 0, sent: 0, skipped: 0, refused: false, counts: null };
  const done = (why) => ({ ...r, why, left: state.queue.length });
  if (plan.length === 0) return done("χωρίς σχέδιο");
  if (ctx.refused) return done("το Google αρνήθηκε σε αυτό το run");
  if (ctx.keptCap > 0 || ctx.budget <= 0) return done("η ζωντανή ύλη έφτασε το ταβάνι");
  let budget = Math.min(perRun, ctx.budget, maxTotal - state.sent);
  if (budget <= 0) return done("το όριο της παρτίδας συμπληρώθηκε");
  r.ran = true;

  const stop = (e) => {
    if (!e?.refused) return false;
    r.refused = true;
    return true;
  };
  // Το πολύ ΕΝΑ νέο ερώτημα ανά run, και μόνο όταν οι κανονικοί τίτλοι της ουράς δεν γεμίζουν το ταβάνι.
  const next = plan.find((p) => !state.asked[p.key]);
  if (next && state.queue.filter((q) => !q.u && !q.late).length < budget) {
    try {
      r.counts = enqueue(state, next, await ask(dayUrl(next)), memo.t[next.source]);
      state.asked[next.key] = { at: new Date().toISOString(), ...r.counts };
      r.asked = next.key;
    } catch (e) {
      if (stop(e)) return done("άρνηση στο ερώτημα");
      const f = ((state.failed ??= {})[next.key] = (state.failed[next.key] ?? 0) + 1);
      if (f >= 3) state.asked[next.key] = { at: new Date().toISOString(), failed: f };
      return done("το ερώτημα απέτυχε");
    }
  }

  // Με τη σειρά της ουράς (όλα κεφαλαία στο τέλος), ένα ένα: η πρώτη άρνηση δεν αφήνει άλλα σε πτήση.
  for (const q of [...state.queue.filter((x) => !x.late), ...state.queue.filter((x) => x.late)]) {
    if (q.u || q.drop) continue;
    if (budget-- <= 0 || Date.now() > deadline) break;
    r.calls++;
    ctx.budget--;
    try {
      const u = await resolve(q.l);
      if (!u) {
        q.tries = (q.tries ?? 0) + 1;
        if (q.tries >= 3) q.drop = 1;
        continue;
      }
      (memo.t[q.s] ??= {})[memoKey(q.l)] = [u, today];
      if (isArticleUrl(u, q.s)) {
        q.u = u;
        r.resolved++;
      } else {
        q.drop = 1;
        r.skipped++;
      }
    } catch (e) {
      if (stop(e)) break;
      q.tries = (q.tries ?? 0) + 1;
      if (q.tries >= 3) q.drop = 1;
    }
  }

  for (const source of Object.keys(GAPS)) {
    const ready = state.queue.filter((q) => q.s === source && q.u).slice(0, maxTotal - state.sent);
    for (let i = 0; i < ready.length; i += BATCH) {
      const part = ready.slice(i, i + BATCH);
      try {
        await post(source, payloadOf(part));
      } catch {
        break; // μένουν στην ουρά με τη διεύθυνσή τους: καμία δεύτερη ανάλυση
      }
      for (const q of part) q.sentAt = 1;
      r.sent += part.length;
      state.sent += part.length;
    }
  }
  state.queue = state.queue.filter((q) => !q.sentAt && !q.drop);
  return done(r.refused ? "στάση: το Google αρνήθηκε" : "");
}

export const gapLine = (r, state) =>
  `Google News χαμένα: ${r.ran ? "" : `δεν έτρεξε (${r.why}) · `}${r.ran && r.why ? `${r.why} · ` : ""}` +
  `ερώτημα ${r.asked ? `${r.asked} (στοιχεία ${r.counts.items}, στην ουρά ${r.counts.queued}, όλα κεφαλαία ${r.counts.late}, εκτός κενού ${r.counts.outside}, γνωστά ${r.counts.known})` : "κανένα"} · ` +
  `αναλύσεις ${r.calls} · στάλθηκαν ${r.sent} · όχι άρθρα ${r.skipped} · στην ουρά ${r.left} · σύνολο ${state.sent}`;
