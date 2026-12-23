// node vendor/anime-ids/build.cjs path/to/anime-offline-database-minified.json.zst
const fs = require('node:fs');
const input = fs.readFileSync(process.argv[2]);
const db = JSON.parse(require('node:zlib').zstdDecompressSync(input));
const records = [], ids = new Map(), mals = new Map();
for (const item of db.data) {
  const extract = host => item.sources.filter(u => u.startsWith(host)).map(u => Number(u.slice(host.length)));
  const aids = extract('https://anidb.net/anime/');
  const mid = extract('https://myanimelist.net/anime/');
  if (aids.length !== 1 || !Number.isSafeInteger(aids[0])) continue;
  const aid = aids[0], mal = mid.length === 1 && Number.isSafeInteger(mid[0]) ? mid[0] : 0;
  ids.set(aid, (ids.get(aid) || 0) + 1);
  mals.set(mal, (mals.get(mal) || 0) + 1);
  records.push([aid, mal, item.animeSeason.year || 0, item.title.replace(/[\t\r\n]/g, ' ')]);
}
const rows = records.filter(([aid]) => ids.get(aid) === 1).sort((a,b) => a[0]-b[0])
  .map(([aid,mal,year,title]) => [aid, mals.get(mal) === 1 ? mal : 0, year, title].join('\t'));
fs.writeFileSync(__dirname + '/catalog.tsv', rows.join('\n') + '\n');
console.log(db.lastUpdate, rows.length);
