// Makes the version for claude.ai in artifact/: the same page without the local server, with trains by the published timetable.
// usage: node tools/build-artifact.mjs
import fs from 'node:fs'; import path from 'node:path';
const ROOT = path.resolve(import.meta.dirname, '..'), OUT = path.join(ROOT, 'artifact'), PUB = path.join(ROOT, 'public'), THREE = path.join(ROOT, 'node_modules/three/build');
fs.rmSync(OUT, { recursive: true, force: true }); fs.cpSync(PUB, OUT, { recursive: true }); fs.mkdirSync(path.join(OUT, 'vendor'));
for (const f of ['three.module.min.js', 'three.core.min.js']) fs.copyFileSync(path.join(THREE, f), path.join(OUT, 'vendor', f));
for (const f of fs.readdirSync(path.join(OUT, 'js'))) { const p = path.join(OUT, 'js', f), s = fs.readFileSync(p, 'utf8'), t = s.replaceAll("from 'three'", "from '../vendor/three.module.min.js'"); if (t !== s) fs.writeFileSync(p, t); }
const p = path.join(OUT, 'index.html'); let h = fs.readFileSync(p, 'utf8'); const put = (a, b) => { if (h.split(a).length !== 2) throw new Error('index.html: ' + a); h = h.replace(a, () => b); };
put('<html lang="en">', '<html lang="en" data-feed="timetable">');
put('<title>Métro de Paris, live</title>', `<title>Paris Métro simulator</title>
<meta name="claude:search" content="A 3D simulation of the Paris Métro to play in the browser, like a train or subway simulator. A dark map shows all 16 lines with trains running by the published timetable. Pick any train, ride along as a passenger, walk through stations with the mouse and keyboard, or drive it yourself with signals, speed limits and doors. Unofficial hobby project.">`);
put('<script type="importmap">{"imports":{"three":"/three/build/three.module.js"}}</script>\n', '');
put('Live map of the Paris Métro', 'Map of the Paris Métro with its trains'); put('Connecting to the live feed', 'Loading the timetable');
put('<button id="cog"', '<button id="app" hidden>Install as app</button><button id="cog"');
put('<script type="module" src="js/main.js"></script>', '<script type="module" src="js/main.js"></script>\n<script type="module" src="js/desktop.js"></script>');
fs.writeFileSync(p, h);
fs.writeFileSync(path.join(OUT, 'js/desktop.js'), `// On claude.ai this page can be installed as a desktop app with its own window and icon.
const D = await window.claude?.use?.('desktop').catch(() => null), b = document.querySelector('#app');
if (D?.app) { const i = new Image(); i.src = 'icon.png'; await i.decode(); const c = document.createElement('canvas'); c.width = c.height = 256; c.getContext('2d').drawImage(i, 0, 0); D.app.dock.setIcon(c.toDataURL('image/png')).catch(() => {}); }
const show = s => { const open = s === 'installed' && D.install.open; b.hidden = !open && s !== 'available'; if (open) b.textContent = 'Open the app'; b.onclick = () => D.install[open ? 'open' : 'request']().then(r => { if (r !== 'opened' && r !== 'cancelled') show(r); }).catch(() => {}); };
if (D?.install && !D.app) show(await D.install.state().catch(() => ''));
`);
fs.appendFileSync(path.join(OUT, 'style.css'), '\n.credit { right: 56px; } /* the comment button of claude.ai sits in this corner */\n');
const icon = path.join(ROOT, 'tools/icon.png'); fs.copyFileSync(icon, path.join(OUT, 'icon.png'));
let n = 0, b = 0; const walk = d => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const q = path.join(d, e.name); if (e.isDirectory()) walk(q); else { n++; b += fs.statSync(q).size; } } }; walk(OUT); console.log(n, 'files,', (b / 1048576).toFixed(1), 'MB');
