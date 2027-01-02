const fs = require("node:fs");
const assert = require("node:assert/strict");
const manifest = "songs/packs.json";
const packs = JSON.parse(fs.readFileSync(manifest, "utf8"));
const write = process.argv.includes("--write");

for (const pack of packs) {
  assert.match(pack.file, /^[\w.-]+\.json$/);
  const cards = JSON.parse(fs.readFileSync(`songs/${pack.file}`, "utf8"));
  assert(Array.isArray(cards) && cards.length, pack.file);
  const ids = new Set();
  const years = [];
  for (const card of cards) {
    const id = card.qr_code_id;
    const where = `${pack.file} / ${id}`;
    assert(typeof id === "string" && id.trim() && !ids.has(id), where);
    ids.add(id);
    assert(Array.isArray(card.songs) && card.songs.length, where);
    for (const song of card.songs) {
      assert(Number.isInteger(song.year) && song.artist && song.title && song.spotify_id, where);
      years.push(song.year);
    }
  }
  const metadata = { songs: years.length, years_min: Math.min(...years), years_max: Math.max(...years) };
  if (write) Object.assign(pack, metadata);
  else assert.deepEqual(pack, { ...pack, ...metadata }, `${pack.file}: run npm run packs`);
}

if (write) fs.writeFileSync(manifest, JSON.stringify(packs, null, 2) + "\n");
console.log(`Validated ${packs.length} song packs`);
