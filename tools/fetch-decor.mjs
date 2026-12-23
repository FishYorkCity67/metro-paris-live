// Station decoration facts (style, colours, vault, platform layout) parsed from French Wikipedia station articles -> public/data/decor.json
import fs from 'node:fs';
import path from 'node:path';
const ROOT = path.resolve(import.meta.dirname, '..'), net = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/data/network.json'))), UA = 'MetroSim/0.1 (local hobby project)';
const API = 'https://fr.wikipedia.org/w/api.php?format=json&formatversion=2&action=query', cf = path.join(ROOT, 'raw', 'wiki.json'), sleep = ms => new Promise(r => setTimeout(r, ms));
const q = async p => { for (let t = 0; t < 4; t++) { const r = await fetch(API + p, { headers: { 'user-agent': UA } }); if (r.ok) return r.json(); await sleep(2500 * (t + 1)); } return null; };
const byLine = {}; for (const r of net.routes) for (const s of r.stops) (byLine[s.name] ??= new Set()).add(r.line);
const norm = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/œ/g, 'oe').replace(/\(.*?\)/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
let pages = fs.existsSync(cf) ? JSON.parse(fs.readFileSync(cf)) : null;
if (!pages) {
  let titles = []; for (const c of ['Station_du_métro_de_Paris', ...Object.keys(net.lines).map(l => `Station_de_la_ligne_${l}_du_métro_de_Paris`)]) { let cont = ''; do { const j = await q(`&list=categorymembers&cmlimit=500&cmnamespace=0&cmtitle=${encodeURIComponent('Catégorie:' + c)}${cont}`); titles.push(...(j?.query?.categorymembers || []).map(m => m.title)); cont = j?.continue ? `&cmcontinue=${encodeURIComponent(j.continue.cmcontinue)}` : ''; } while (cont); }
  titles = [...new Set(titles)]; console.log('articles', titles.length); pages = {};
  const B = []; for (let i = 0; i < titles.length; i += 25) B.push(titles.slice(i, i + 25));
  await Promise.all([0, 1].map(async w => { for (let i = w; i < B.length; i += 2) { const j = await q(`&prop=revisions&rvprop=content&rvslots=main&titles=${encodeURIComponent(B[i].join('|'))}`); for (const p of j?.query?.pages || []) pages[p.title] = p.revisions?.[0]?.slots?.main?.content || ''; } }));
  fs.writeFileSync(cf, JSON.stringify(pages));
}
{ // anything still missing or empty: ask by title (redirects resolved), small batches
  const have = new Map(Object.entries(pages).filter(([, v]) => v).map(([t]) => [norm(t), t])), want = Object.keys(byLine).filter(n => !have.has(norm(n)));
  const T = n => { const b = n.replace(/ - /g, ' - ').replace(/–/g, ' - '); return [`${b} (métro de Paris)`, b.replace(/ - /g, '-') + ' (métro de Paris)', b.replace(/ - /g, ' – ') + ' (métro de Paris)', b.replace(/'/g, '’') + ' (métro de Paris)', `Gare de ${b}`, `Gare d'${b}`]; };
  const L = []; for (const n of want) for (const t of new Set(T(n))) L.push([t, n]); const B = []; for (let i = 0; i < L.length; i += 24) B.push(L.slice(i, i + 24)); console.log('by title', want.length, 'batches', B.length);
  await Promise.all([0, 1].map(async w => { for (let i = w; i < B.length; i += 2) { let c = ''; for (let g = 0; g < 6; g++) { const j = await q(`&redirects=1&prop=revisions&rvprop=content&rvslots=main&titles=${encodeURIComponent(B[i].map(x => x[0]).join('|'))}${c}`); const red = new Map([...(j?.query?.normalized || []), ...(j?.query?.redirects || [])].map(r => [r.from, r.to])); for (const p of j?.query?.pages || []) { const txt = p.revisions?.[0]?.slots?.main?.content; if (!txt || !/métro/i.test(txt)) continue; for (const [t, n] of B[i]) { let u = t; for (let k = 0; k < 3 && red.has(u); k++) u = red.get(u); if (u === p.title && !pages[n]) pages[n] = txt; } } if (!j?.continue) break; c = Object.entries(j.continue).map(([k, v]) => `&${k}=${encodeURIComponent(v)}`).join(''); } } }));
  for (const k of Object.keys(pages)) if (!pages[k]) delete pages[k]; fs.writeFileSync(cf, JSON.stringify(pages));
}
const COL = [['orange', /orang/], ['jaune', /jaune/], ['vert', /vert[es]?\b/], ['bleu', /bleu/], ['rouge', /roug/], ['violet', /violet|mauve/], ['marron', /marron|brun/], ['miel', /miel/], ['gris', /gris/], ['blanc', /blanc/]];
const col = t => { let b = null, bi = 1e9; for (const [k, re] of COL) { const m = t.search(re); if (m >= 0 && m < bi) { bi = m; b = k; } } return b; };
const idx = new Map(Object.keys(pages).map(t => [norm(t), t])), out = {}; let found = 0; const miss = []; const cnt = {};
for (const [name, lines] of Object.entries(byLine)) {
  const t = idx.get(norm(name)) || [...idx].find(([k]) => k.startsWith(norm(name) + ' '))?.[1]; if (!t) { miss.push(name); continue; } found++;
  const raw = pages[t].replace(/<ref[^>]*\/>/g, '').replace(/<ref[\s\S]*?<\/ref>/g, '').replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1').replace(/\{\{(?:[^{}|]*\|)?([^{}]*)\}\}/g, '$1').replace(/'''?/g, ''), quais = raw.match(/=+\s*Quais?[^=]*=+([\s\S]*?)(?=\n==[^=]|\n=== *(Inter|Acc|Fré)|$)/i)?.[1] || raw;
  for (const line of lines) {
    let d = quais; if (lines.size > 1) { const n = line.replace('bis', '\\s*bis'), paras = quais.split(/\n+/).filter(p => new RegExp(`lignes?\\s+(?:[\\d, ]+(?:et )?)*${n}\\b`, 'i').test(p)); if (paras.length) d = paras.join(' '); }
    if (!/Andreu-Motte|dire|carross|Nord-Sud|Gaudin|biseaut|faïence|voûte/i.test(d)) d = quais; const has = re => re.test(d), o = {}; const near = (re, n = 130) => { const m = d.match(re); return m ? d.slice(m.index, m.index + n) : ''; };
    if (has(/Andreu-Motte/i)) { o.style = 'motte'; const m = near(/rampes? lumineuses?|bandeaux? d['’]éclairage/i, 90); o.color = col(m) || col(near(/Andreu-Motte/i, 300)); }
    else if (has(/Ou[ïi]-dire/i)) { o.style = 'ouidire'; o.color = col(near(/Ou[ïi]-dire/i, 160)); }
    else if (has(/carross(age|ée|é)/i) && !has(/carrossage (a été|est) (déposé|retiré)|dépose de son carrossage/i)) { o.style = 'carrosse'; o.color = col(near(/montants? horizontaux|carross/i, 160)); }
    else if (has(/Mouton-Duvernet/i) && has(/orang/i)) { o.style = 'orange'; }
    else if (has(/Nord-Sud/i) && has(/frise|cadres? publicitaires? .{0,60}(vert|marron|brun|bleu)/i)) { o.style = 'nordsud'; o.color = col(near(/Nord-Sud/i, 400).replace(/blanc\w*/g, '')) || 'vert'; }
    else if (has(/renouveau du métro|Bruno-Gaudin|Gaudin/i)) o.style = 'gaudin';
    else if (has(/faïence|biseaut/i)) o.style = 'cmp';
    if (has(/cadres? publicitaires? .{0,80}(céramique|faïence)/i)) { o.frame = col(near(/cadres? publicitaires?/i, 170).replace(/faïence blanche|blanc\w*/g, '')) || 'miel'; }
    if (has(/carreaux? .{0,40}plats?|plats? .{0,20}(blancs|disposés)/i)) o.flat = 1; if (has(/noms? .{0,60}(faïence|incrust)/i)) o.nameTile = 1;
    if (has(/quai central/i)) o.central = 1; if (has(/deux quais latéraux|quais latéraux/i)) o.side = 1; if (has(/tablier métallique|plafond .{0,40}(métallique|horizontal|poutr)|piédroits verticaux/i) && !has(/voûte .{0,20}elliptique/i)) o.box = 1; if (has(/voûte .{0,20}elliptique/i)) o.vault = 1;
    if (has(/sièges? .{0,60}/i)) o.seat = col(near(/sièges?|banquettes?|coque/i, 120)); out[name + '|' + line] = o; cnt[o.style || '-'] = (cnt[o.style || '-'] || 0) + 1;
  }
}
fs.writeFileSync(path.join(ROOT, 'public/data/decor.json'), JSON.stringify(out)); console.log('missing', miss.length, miss.slice(0, 40).join('; ')); console.log('stations', Object.keys(byLine).length, 'with article', found, cnt, 'colours', Object.values(out).reduce((a, o) => (o.color && (a[o.style + ':' + o.color] = (a[o.style + ':' + o.color] || 0) + 1), a), {}), 'box', Object.values(out).filter(o => o.box).length, 'central', Object.values(out).filter(o => o.central).length);
for (const k of ['Abbesses|12', 'Concorde|12', 'Bir-Hakeim|6', 'Arts et Métiers|11', 'Louis Blanc|7', 'Pasteur|6', 'Bastille|1', 'Exelmans|9', 'Mouton-Duvernet|4']) console.log(k, JSON.stringify(out[k]));
