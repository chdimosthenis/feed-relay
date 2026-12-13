// Γραμμή 1 (χάρτης 8000, 13/12/2026): ποιος από τους ανοιχτούς έχει sitemap που καλύπτει 30/11-13/12. ΜΟΝΟ ΜΕΤΡΗΣΗ,
// μόνο σε κλάδο. ΩΣ 2 ΑΙΤΗΜΑΤΑ ΑΝΑ ΠΗΓΗ: robots.txt και ΕΝΑ ευρετήριο (το δηλωμένο, αλλιώς /sitemap.xml). Όπου την
// πόρτα την ξέρουμε (`known`), τα δύο αιτήματα πάνε στο ευρετήριο μηνών και στο παιδί του Δεκεμβρίου.
// Στάση ΑΝΑ ΠΗΓΗ στην πρώτη άρνηση, δοκιμασία ή σφάλμα δικτύου. Στο log μόνο πλήθη.
import { writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { childrenOf, makeAsker, parseIndex, parseUrls, seal } from "./door-read.mjs";

export const SITES = [
  { source: "Reporter Cyprus", host: "www.reporter.com.cy", known: "/sitemaps/sitemap-monthly.xml" },
  { source: "Kathimerini Cyprus", host: "www.kathimerini.com.cy" },
  { source: "Stockwatch", host: "www.stockwatch.com.cy" },
  { source: "Sportdog", host: "www.sportdog.gr" },
  { source: "Gavros", host: "www.gavros.gr" },
  { source: "iatronet", host: "www.iatronet.gr" },
  { source: "WorldEnergyNews", host: "www.worldenergynews.gr" },
  { source: "Economy Today", host: "economytoday.sigmalive.com" },
];

export const declaredSitemaps = (robots) => [...(robots ?? "").matchAll(/^\s*sitemap:\s*(\S+)/gim)].map((m) => m[1]);
/** Ένα αίτημα μένει: το γενικό ευρετήριο αν δηλώνεται, αλλιώς το πρώτο της ίδιας πηγής. */
export function pickRoot(declared, host) {
  const own = declared.map((u) => u.replace(/^http:/, "https:")).filter((u) => u.startsWith(`https://${host}/`));
  return own.find((u) => /sitemap[-_]?(index)?\.xml(\.gz)?$/i.test(u)) ?? own[0] ?? `https://${host}/sitemap.xml`;
}

export async function measure(site, opts = {}) {
  const { ask, st } = makeAsker({ max: 2, host: site.host, ...opts });
  const bodies = {};
  const get = async (url, kind) => (bodies[url] = await ask(url, kind));
  if (site.known) {
    const ix = await get(`https://${site.host}${site.known}`, "sitemap");
    const child = childrenOf(parseIndex(ix ?? ""), ["2026-12"])[0];
    if (child) await get(child.loc, "sitemap");
  } else {
    const robots = await get(`https://${site.host}/robots.txt`, "none");
    if (!st.stopped) await get(pickRoot(declaredSitemaps(robots), site.host), "sitemap");
  }
  return { source: site.source, st, bodies };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const out = [];
  for (const s of SITES) {
    const r = await measure(s);
    const last = Object.values(r.bodies).at(-1) ?? "";
    console.log(`${s.source}: ${r.st.requests} αιτήματα, κωδικοί ${JSON.stringify(r.st.codes)}, παιδιά ${parseIndex(last).length}, διευθύνσεις ${parseUrls(last).length}, στάση: ${r.st.stopped ?? "καμία"}`);
    out.push(r);
  }
  writeFileSync("out.bin", seal(out, Buffer.from(process.env.PUBKEY, "base64").toString()));
}
