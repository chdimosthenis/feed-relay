/**
 * ΤΙ ΚΑΝΕΙ ΤΟ ΠΕΡΙΣΣΕΥΜΑ ΤΩΝ ΑΝΑΛΥΣΕΩΝ (χάρτης 7981/7982, 13/12/2026).
 *
 * Μετρημένο 13/12 10:47-21:35Z: 179 σημερινά άρθρα βγήκαν από τα 25 νεότερα της πηγής τους χωρίς
 * ανάλυση και δεν μπήκαν ποτέ, ενώ καθαρά runs τελείωναν με αναλύσεις που περίσσευαν. Και στις
 * 21:34Z έμειναν 5 ζωντανά έξω, επειδή τελείωσε το μερίδιο του κύματός τους, με 94 ελεύθερες.
 *
 * ⛔ ΚΑΝΕΝΑ ΝΕΟ RUN, ΚΑΜΙΑ ΑΥΞΗΣΗ ΤΟΥ ΤΑΒΑΝΙΟΥ, ΚΑΝΕΝΑ ΕΡΩΤΗΜΑ ΡΟΗΣ: οι σύνδεσμοι υπάρχουν ήδη.
 * ⛔ Μετά από 429/503 οπουδήποτε στο run δεν τρέχει τίποτα από εδώ, και η πρώτη άρνηση σταματά.
 * ⛔ ΔΗΜΟΣΙΟ αποθετήριο: στο log μόνο πλήθη.
 */
import { BATCH, payloadOf } from "./gn-gap.mjs";
import { gSeenTwin, hasRealTitle, isLateTitle, PENDING_G } from "./link-memo.mjs";

/** Κυκλικά: το 1ο κάθε πηγής, μετά το 2ο. Όλα τα `late` μετά από όλα τα κανονικά. */
export function roundRobin(lists) {
  const out = [];
  for (const late of [false, true]) {
    const part = lists.map((l) => l.filter((x) => Boolean(x.late) === late));
    for (let k = 0; k < Math.max(0, ...part.map((l) => l.length)); k++) for (const l of part) if (k < l.length) out.push(l[k]);
  }
  return out;
}

/** Ένα ένα· γυρίζει {calls, done, refused}. `onUrl(item, url|null)` για κάθε απάντηση. */
async function walk(items, { ctx, resolve, deadline, max, onUrl }) {
  let calls = 0;
  for (const it of items) {
    if (calls >= max || ctx.budget <= 0 || Date.now() > deadline) break;
    calls++;
    ctx.budget--;
    let url = null;
    try {
      url = await resolve(it.link);
    } catch (e) {
      if (e?.refused) return { calls, refused: true };
    }
    onUrl(it, url);
  }
  return { calls, refused: false };
}

/** Στέλνει ανά πηγή σε φορτία των 25. Ό,τι αποτύχει γυρίζει στο `onFail`. */
async function send(bySource, post, onFail = () => {}) {
  let sent = 0;
  for (const [source, items] of bySource) {
    for (let i = 0; i < items.length; i += BATCH) {
      const part = items.slice(i, i + BATCH);
      try {
        await post(source, payloadOf(part));
        sent += part.length;
      } catch {
        for (const x of part) onFail(source, x);
      }
    }
  }
  return sent;
}
const add = (m, k, v) => (m.has(k) ? m.get(k).push(v) : m.set(k, [v]));
const dated = (it) => Number.isFinite(it.at);

/**
 * (1) Τα ζωντανά που έκοψε το μερίδιο του κύματος. `plans` = τα σχέδια του run με ουρά που έμεινε.
 * Αν η αποστολή αποτύχει, η διεύθυνση είναι ήδη στη μνήμη και φεύγει με το επόμενο φορτίο της πηγής.
 */
export async function spareLive({ plans, ctx, today, resolve, post, deadline = Infinity }) {
  const items = roundRobin(plans.map((p) => p.queue.map((f) => ({ ...f, plan: p })))).filter(dated);
  const r = { waiting: items.length, calls: 0, sent: 0, refused: false };
  if (ctx.refused || items.length === 0) return { ...r, refused: ctx.refused };
  const ready = new Map();
  const w = await walk(items, {
    ctx, resolve, deadline, max: Infinity,
    onUrl: (it, url) => {
      ctx.keptCap--;
      if (!url) {
        ctx.failures++;
        return;
      }
      // 8183: είχε φύγει με Google («P»): μαζί και ο σύνδεσμος, για να αλλάξει η ΙΔΙΑ γραμμή.
      const wasG = it.plan.entries[it.key]?.[0] === PENDING_G;
      it.plan.entries[it.key] = [url, today];
      ctx.resolved++;
      if (wasG) ctx.gUpgraded = (ctx.gUpgraded ?? 0) + 1;
      add(ready, it.plan.source, { t: it.title, u: url, at: it.at, ...(wasG ? { g: it.link } : {}) });
    },
  });
  ctx.calls += w.calls;
  return { ...r, calls: w.calls, refused: w.refused, sent: await send(ready, post) };
}

/**
 * (2) Όσα βγήκαν από τα 25 χωρίς ανάλυση (gn-dropped.mjs): νεότερα πρώτα, κυκλικά ανά πηγή.
 * Ό,τι αναλυθεί βγαίνει από το αρχείο· μετά από τρεις αστοχίες δεν ξαναδοκιμάζεται.
 */
export async function spareDropped({ record, memo, ctx, today, resolve, post, perRun, deadline = Infinity }) {
  // Αναλύθηκε εν τω μεταξύ από τη ζωντανή λωρίδα: έφυγε ήδη με το φορτίο της πηγής.
  for (const [source, e] of Object.entries(record.dropped))
    for (const [k, d] of Object.entries(e)) if (!d.u && memo.t[source]?.[k]) delete e[k];
  const lists = Object.entries(record.dropped).map(([source, e]) =>
    Object.entries(e)
      .filter(([, d]) => Number.isFinite(d.pub) && !(d.tries >= 3))
      .map(([key, d]) => ({ source, key, d, link: d.link, at: d.pub, late: isLateTitle(source, d.title) }))
      .sort((a, b) => b.at - a.at),
  );
  const all = roundRobin(lists);
  const count = () => Object.values(record.dropped).reduce((n, e) => n + Object.values(e).filter((d) => !(d.tries >= 3)).length, 0);
  const r = { ran: false, calls: 0, sent: 0, refused: false, left: count() };
  if (ctx.refused || ctx.keptCap > 0 || perRun <= 0 || all.length === 0) return r;
  const ready = new Map();
  // 8245: ό,τι έφυγε ήδη ως G από την ουρά (`d.g`) παίρνει και τον σύνδεσμο, για να αλλάξει η ΙΔΙΑ γραμμή.
  const take = (it, url) => add(ready, it.source, { t: it.d.title, u: url, at: it.at, key: it.key, ...(it.d.g ? { g: it.link } : {}) });
  for (const it of all) if (it.d.u) take(it, it.d.u);
  const w = await walk(all.filter((it) => !it.d.u), {
    ctx, resolve, deadline, max: perRun,
    onUrl: (it, url) => {
      if (!url) {
        it.d.tries = (it.d.tries ?? 0) + 1;
        return;
      }
      (memo.t[it.source] ??= {})[it.key] = [url, today];
      it.d.u = url;
      take(it, url);
    },
  });
  const failed = new Set();
  const sent = await send(ready, post, (source, x) => failed.add(`${source}|${x.key}`));
  for (const [source, items] of ready) for (const x of items) if (!failed.has(`${source}|${x.key}`)) delete record.dropped[source][x.key];
  return { ran: true, calls: w.calls, sent, refused: w.refused, left: count() };
}

/**
 * (3) ΧΑΡΤΗΣ 8245: Η ΟΥΡΑ ΤΩΝ ΠΗΓΩΝ ΑΡΝΗΣΗΣ ΦΕΥΓΕΙ ΩΣ G, ΧΩΡΙΣ ΑΝΑΛΥΣΗ. Μηδέν αιτήματα στο Google:
 * μόνο αποστολή στον fetcher με τον σύνδεσμο Google ως url (ο fetcher κρατά τον κανόνα άρνησης,
 * τίτλου και δίδυμου ±12h). Το στοιχείο ΜΕΝΕΙ στην ουρά με `g`: αν αργότερα αναλυθεί από το
 * περίσσευμα, φεύγει με `<gn>` και η ίδια γραμμή παίρνει τη διεύθυνση του εκδότη.
 * Σειρά: τα παλαιότερα πρώτα (`at`, μετά `pub`), κυκλικά ανά πηγή (χάρτης 8247).
 * Δόσεις: `perRun` ανά run και `maxTotal` συνολικά (μετρητής `record.gBacklogSent`). 0 = κλειστό.
 */
export async function gBacklog({ record, gRowSources, post, perRun, maxTotal = Infinity, nowMs, ctx = {} }) {
  const total = record.gBacklogSent ?? 0;
  const room = Math.min(perRun, Math.max(0, maxTotal - total));
  const r = { sent: 0, failed: 0, total, waiting: 0, twins: 0 };
  const lists = Object.entries(record.dropped)
    .filter(([source]) => gRowSources.has(source))
    .map(([source, e]) =>
      Object.entries(e)
        .filter(([, d]) => !d.g && !d.u && Number.isFinite(d.pub) && hasRealTitle(d.title))
        .map(([key, d]) => ({ source, key, d }))
        // 8247: ΠΑΛΑΙΟΤΕΡΑ ΠΡΩΤΑ, με τη σειρά που τα πετά το όριο των 200 (saveDropped: `at`).
        .sort((a, b) => (a.d.at ?? 0) - (b.d.at ?? 0) || a.d.pub - b.d.pub),
    );
  r.waiting = lists.reduce((n, l) => n + l.length, 0);
  if (room <= 0 || r.waiting === 0) return r;
  // 8254: ένα ανά πηγή + τίτλο + ±12h σε όλο το run (και μαζί με τις ζωντανές G του `ctx.gSeen`).
  // 8256: ο δίδυμος ΔΕΝ στέλνεται, και μαρκάρεται «g» ΜΟΝΟ αν ο αδελφός του έφυγε επιτυχώς σε αυτό
  // το run (ζωντανή G ή στοιχείο ουράς που δεν απέτυχε). Αλλιώς μένει όπως ήταν για το επόμενο run.
  const ready = new Map();
  const twinsOf = [];
  let picked = 0;
  for (const it of roundRobin(lists)) {
    if (picked >= room) break;
    const sib = gSeenTwin(ctx, it.source, it.d.title, it.d.pub, it);
    if (sib) {
      twinsOf.push([it, sib.ref]);
      continue;
    }
    add(ready, it.source, { t: it.d.title, u: it.d.link, at: it.d.pub, key: it.key, it });
    picked++;
  }
  const failed = new Set();
  r.sent = await send(ready, post, (source, x) => failed.add(`${source}|${x.key}`));
  r.failed = failed.size;
  for (const [source, items] of ready)
    for (const x of items) if (!failed.has(`${source}|${x.key}`)) x.it.d.g = nowMs;
  for (const [it, sib] of twinsOf) {
    const ok = sib === null || (sib.d.g === nowMs && !failed.has(`${sib.source}|${sib.key}`));
    if (!ok) continue;
    it.d.g = nowMs;
    r.twins++;
  }
  record.gBacklogSent = total + r.sent;
  r.total = record.gBacklogSent;
  r.waiting -= r.sent + r.twins;
  return r;
}

export const gBacklogLine = (r) =>
  `ουρά G (8245): στάλθηκαν ${r.sent}${r.failed ? `, απέτυχαν ${r.failed}` : ""}${r.twins ? `, δίδυμοι χωρίς αποστολή ${r.twins}` : ""} · σύνολο ${r.total} · περιμένουν ${r.waiting}`;

export const spareLine = (live, dropped) =>
  `Google News περίσσευμα: ζωντανά σε αναμονή ${live.waiting}, αναλύσεις ${live.calls}, στάλθηκαν ${live.sent} · ` +
  `όσα βγήκαν: ${dropped.ran ? "" : "δεν έτρεξε, "}αναλύσεις ${dropped.calls}, στάλθηκαν ${dropped.sent}, μένουν ${dropped.left}` +
  (live.refused || dropped.refused ? " · ΣΤΑΣΗ 429/503" : "");
