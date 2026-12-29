// Headlines, kept ten minutes to a row. Cloudflare counts every row that is read, so reading three days of headlines
// costs a few hundred rows here instead of tens of thousands (Anshul, 27 December 2026: stay on the free plan).
export const KEEP_DAYS = 45;
export const SHELF_SCHEMA = ["CREATE TABLE IF NOT EXISTS shelf (kind TEXT NOT NULL, slot TEXT NOT NULL, lines TEXT NOT NULL, PRIMARY KEY (kind, slot)) WITHOUT ROWID"];
const slotOf = (t) => t.slice(0, 15), clean = (v) => String(v ?? "").replace(/[\t\n\r]+/g, " ");
const lineOf = (i) => [i.outlet, i.title, i.url, i.published, i.found_at, i.first ? 1 : ""].map(clean).join("\t") + "\n";

// Adds new headlines. Items need outlet, title, url, published, found_at and first.
export async function putOnShelf(db, kind, items) {
  const by = new Map(); for (const i of items) { const s = slotOf(i.found_at); if (!by.has(s)) by.set(s, []); by.get(s).push(i); }
  for (const [slot, list] of by) for (let n = 0; n < list.length; n += 800) {
    const lines = list.slice(n, n + 800).map(lineOf).join("");
    // A row can hold 2 MB. When one is nearly full, the rest goes in a row beside it.
    const r = await db.prepare("INSERT INTO shelf (kind, slot, lines) VALUES (?1, ?2, ?3) ON CONFLICT(kind, slot) DO UPDATE SET lines = lines || ?3 WHERE length(CAST(lines AS BLOB)) < 700000").bind(kind, slot, lines).run();
    if (!r.meta.changes) await db.prepare("INSERT INTO shelf (kind, slot, lines) VALUES (?, ?, ?)").bind(kind, `${slot}~${crypto.randomUUID()}`, lines).run();
  }
}
// Upper and lower case count as the same for A to Z, here and in the database alike.
export const lowAscii = (v) => v.replace(/[A-Z]/g, (c) => c.toLowerCase());
const WINDOW = 4 * 86400000;
// Headlines of these kinds found since a moment, newest days first. words must all be in the title. It reads four days
// at a time, so a search over 45 days never holds everything at once, and stops when it has enough.
export async function fromShelf(db, kinds, since, { words = [], enough = Infinity } = {}) {
  const out = [], low = words.map(lowAscii), start = Date.parse(since);
  const sql = `SELECT lines FROM shelf WHERE kind IN (${kinds.map(() => "?").join(",")}) AND slot >= ? AND slot < ?${low.map(() => " AND instr(lower(lines), ?) > 0").join("")}`;
  for (let to = Date.now() + 1200000; to > start && out.length < enough; to -= WINDOW) {
    const { results } = await db.prepare(sql).bind(...kinds, slotOf(new Date(Math.max(start, to - WINDOW)).toISOString()), slotOf(new Date(to).toISOString()), ...low).all();
    for (const r of results) for (const line of r.lines.split("\n")) {
      if (!line) continue;
      const [outlet, title, url, published, found_at, first] = line.split("\t");
      if (found_at <= since || low.length && !low.every((w) => lowAscii(title).includes(w))) continue;
      out.push({ outlet, title, url, published: published || null, found_at, first: first === "1", at: published || found_at });
    }
  }
  return out;
}
// Runs once, to put every headline already kept onto the shelf. One batch, so it happens fully or not at all.
export async function fillShelf(db) {
  if (await db.prepare("SELECT 1 FROM meta WHERE key = 'shelf_ready'").first()) return;
  const c = (x) => `replace(replace(replace(coalesce(${x}, ''), char(9), ' '), char(10), ' '), char(13), ' ')`;
  const line = ["i.outlet", "i.title", "i.url", "i.published", "i.found_at"].map(c).join(" || char(9) || ") + " || char(9) || CASE i.first WHEN 1 THEN '1' ELSE '' END || char(10)";
  await db.batch([
    db.prepare("DELETE FROM shelf"),
    db.prepare(`INSERT INTO shelf (kind, slot, lines) SELECT kind, slot || CASE part WHEN 0 THEN '' ELSE '~' || part END, group_concat(line, '') FROM (SELECT i.kind, substr(i.found_at, 1, 15) AS slot, (row_number() OVER (PARTITION BY i.kind, substr(i.found_at, 1, 15) ORDER BY i.found_at) - 1) / 800 AS part, ${line} AS line FROM (SELECT s.kind, s.name AS outlet, x.title, x.url, x.published, x.found_at, x.first FROM sources s CROSS JOIN source_items x ON x.source_id = s.id WHERE s.kind IN ('media','local','unwind','world') AND s.active = 1) i) GROUP BY kind, slot, part`),
    db.prepare("INSERT OR REPLACE INTO meta (key, value) VALUES ('shelf_ready', ?)").bind(new Date().toISOString())
  ]);
}
export const tidyShelf = (db) => db.prepare("DELETE FROM shelf WHERE slot < ?").bind(slotOf(new Date(Date.now() - KEEP_DAYS * 86400000).toISOString())).run();
