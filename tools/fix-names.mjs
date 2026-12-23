// Gives every station one spelling across all lines (OpenStreetMap spells a few differently per direction).
// Run after build-network.mjs and fetch-decor.mjs.
import fs from 'node:fs';
const F = {
  'Reuilly — Diderot': 'Reuilly - Diderot',
  'Champs-Elysées - Clémenceau': 'Champs-Élysées - Clemenceau',
  'Réaumur Sébastopol': 'Réaumur - Sébastopol',
  'Saint-Denis-Université': 'Saint-Denis - Université',
  'Chevilly-Larue (Marché International)': 'Chevilly-Larue',
};
for (const f of ['network.json', 'decor.json']) {
  const p = new URL('../public/data/' + f, import.meta.url); let t = fs.readFileSync(p, 'utf8'), n = 0;
  for (const [a, b] of Object.entries(F)) { const parts = t.split(JSON.stringify(a)); n += parts.length - 1; t = parts.join(JSON.stringify(b)); }
  const j = JSON.parse(t);
  // République, line 9: two half-stations, one platform per direction. Any second one mapped belongs to line 8.
  for (const r of j.routes || []) if (r.line === '9') for (const s of r.stops) if (s.name === 'République') { if (r.stops.at(-1).name === 'Mairie de Montreuil') { s.L = 1; s.R = 0; } else { s.L = 0; s.R = 1; } }
  fs.writeFileSync(p, JSON.stringify(j)); console.log(f, n, 'names changed');
}
