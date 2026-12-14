// Χάρτης 7976, μόνο ανάγνωση: το gn-dropped.json της cache, κρυπτογραφημένο με δημόσιο κλειδί μιας χρήσης.
// Κανένα αίτημα πουθενά. Στο log μόνο πλήθη.
import { createCipheriv, publicEncrypt, randomBytes } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
const out = {};
for (const f of ["gn-dropped.json", "gn-links.json"]) {
  const raw = readFileSync(f);
  const j = JSON.parse(raw);
  if (f === "gn-dropped.json") {
    out.dropped = j.dropped;
    out.pending = j.pending;
  } else {
    // Ποια από αυτά αναλύθηκαν ΜΕΤΑ: μόνο τα κλειδιά τους.
    out.own = j.own ?? {}; // χάρτης 8091: αποτυπώματα τίτλων της ροής του εκδότη, για έλεγχο στη D1
    out.resolved = {};
    for (const [s, e] of Object.entries(out.dropped))
      out.resolved[s] = Object.fromEntries(Object.keys(e).filter((k) => j.t[s]?.[k]).map((k) => [k, j.t[s][k][0]]));
  }
}
const n = Object.values(out.dropped).reduce((a, e) => a + Object.keys(e).length, 0);
console.log(`βγήκαν χωρίς ανάλυση ${n} σε ${Object.values(out.dropped).filter((e) => Object.keys(e).length).length} πηγές · αναλύθηκαν αργότερα ${Object.values(out.resolved).reduce((a, e) => a + Object.keys(e).length, 0)}`);
const key = randomBytes(32);
const iv = randomBytes(12);
const c = createCipheriv("aes-256-gcm", key, iv);
const body = Buffer.concat([c.update(JSON.stringify(out)), c.final()]);
const pem = Buffer.from(process.env.PUBKEY, "base64").toString();
writeFileSync("out.bin", JSON.stringify({ k: publicEncrypt(pem, key).toString("base64"), iv: iv.toString("base64"), tag: c.getAuthTag().toString("base64"), body: body.toString("base64") }));
