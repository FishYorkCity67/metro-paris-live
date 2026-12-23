// Prints a summary of the live feed: node tools/test-feed.mjs
import { start, getState } from '../server/feed.mjs';
start();
for (let i = 0; i < 40; i++) { await new Promise(r => setTimeout(r, 1000)); if (getState().updated && getState().alerts.length) break; }
const s = getState(); console.log(s.source, s.error, s.perLine, s.trains.length, s.alerts.length);
console.log(s.trains.filter(t => t.line === '8').map(t => t.r + ':' + t.stops.length + ' ' + t.stops[0][0] + '-' + t.stops.at(-1)[0]).join(' | '));
let v = 0, slow = 0, n = 0; for (const t of s.trains) for (let i = 1; i < t.stops.length; i++) { n++; if (t.stops[i][1] <= t.stops[i - 1][2]) v++; if (t.stops[i][1] - t.stops[i - 1][2] > 300) slow++; } console.log('legs', n, 'non-monotonic', v, '>5min', slow);
console.log(JSON.stringify(s.alerts.map(a => [a.lines, a.title])).slice(0, 900)); process.exit();
