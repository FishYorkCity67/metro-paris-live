// The train you are on. As a passenger it runs to the live timetable; as driver you have the controls.
import { runProfile } from './live.js';
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
export class Ride {
  constructor(tr, live, spec, len, world) {
    this.tr = tr; this.live = live; this.spec = spec; this.len = len; this.world = world; this.route = tr.route; this.v = tr.v || 0; this.a = 0; this.s = tr.s; this.doors = 0; this.doorTarget = 0; this.notch = 0; this.eb = false; this.drive = false; this.events = []; this.score = { stops: 0, sum: 0, last: null }; this.dwellMin = 0; this.msg = ''; tr.owned = true;
    const t = live.now(), p = live.at(tr, t, {}), A = p && tr.path[p.k], B = p && tr.path[p.k + 1]; this.k = p ? p.stop : Math.max(0, tr.route.stops.findLastIndex(q => q.s < tr.s + 6)); // last stop index reached
    if (!p || p.dwell || !B) { this.state = 'dwell'; this.v = 0; this.doors = this.doorTarget = 1; this.since = t - 5; } else { this.state = 'run'; this.run = { s0: A.s, s1: B.s, e: Math.max(0, t - tr.off - A.dep), T: B.arr - A.dep, to: Math.min(B.i, this.route.stops.length - 1) }; this.v = p.v; }
  }
  emit(e, d) { this.events.push([e, d]); }
  next() { return this.state === 'dwell' && !this.departing ? this.after() : this.run ? this.run.to : this.nextIdx(); }
  skips(i) { const c = this.tr.stops; return !c.some(x => x[0] === i) && c.some(x => x[0] < i) && c.some(x => x[0] > i); } // closed station: the train passes through
  nextIdx() { const S = this.route.stops; for (let i = 0; i < S.length; i++) if (S[i].s > this.s - 6 && i > this.k && !this.skips(i)) return i; return S.length - 1; }
  after() { for (let i = this.k + 1; i < this.route.stops.length; i++) if (!this.skips(i)) return i; return this.route.stops.length - 1; }
  leaveTime() { const c = this.tr.stops.find(c => c[0] === this.k); return c ? c[2] : this.since + 22; }
  arrive(i) { const c = this.tr.stops.find(c => c[0] === i); return c ? c[1] : null; }
  sides(i = this.k) { const s = this.route.stops[i]; const q = this.world.plan?.st[i]; return q ? { L: q.L && !(q.kind === 'side' && q.R), R: q.R } : { L: s.L, R: s.R }; }
  takeControls(on) { if (on === this.drive) return; this.drive = on; this.notch = 0; this.eb = false; if (on) { this.run = null; this.msg = this.state === 'dwell' ? 'Close the doors, then pull away.' : ''; } else if (this.state !== 'dwell' || this.v > 0) this.autoFrom(); }
  autoFrom() { // the next stop that can still be reached with the brakes; who stands at a platform already stays there
    const S = this.route.stops, h = S.findIndex(q => Math.abs(q.s - this.s) < 5.5), t = this.live.now(); if (this.v < .1 && h >= 0 && h !== this.k) { this.stopAt(h, t); return; } let i = this.nextIdx(); while (i < S.length - 1 && (S[i].s - this.s < this.v * this.v / 1.7 - 1 || this.skips(i))) i++; const s1 = S[i].s; this.auto = { to: i, s1 }; this.run = null; this.state = 'run'; }
  update(dt) {
    const t = this.live.now(), S = this.route.stops; this.doors += clamp(this.doorTarget - this.doors, -dt / 1.9, dt / 1.7); const v0 = this.v;
    if (this.drive) this.manual(dt, t); else if (this.state === 'dwell') this.dwell(t); else if (this.auto) this.autopilot(dt, t);
    else { const R = this.run, p = runProfile(R.s1 - R.s0, R.T, R.e += dt); const ns = R.s0 + p.d; this.s = Math.max(this.s, ns); this.v = p.v; if (!this.said && R.s1 - this.s < Math.min(260, (R.s1 - R.s0) * .45)) { this.said = true; this.emit('approach', R.to); } if (R.e >= R.T) this.stopAt(R.to, t); }
    this.a += ((this.v - v0) / Math.max(dt, 1e-3) - this.a) * Math.min(1, dt * 5); this.tr.s = this.s; this.tr.v = this.v; this.tr.next = this.next(); this.tr.dwell = this.state === 'dwell';
  }
  stopAt(i, t) { if (Math.abs(this.s - S0(this.route, i)) < .3) this.s = S0(this.route, i); this.v = 0; this.k = i; this.state = 'dwell'; this.run = this.auto = null; this.since = t; this.departing = false; this.emit('stopped', i); this.opened = false; }
  dwell(t) { const last = this.k >= this.route.stops.length - 1; if (!this.opened && t - this.since > .7 && this.doors < .01 && !this.departing) { this.opened = true; this.doorTarget = 1; this.emit('open'); } if (last) return; const L = Math.max(this.leaveTime(), this.since + 13);
    if (!this.departing && t > L - 5.2 && this.doors > .98) { this.departing = true; this.tc = t; this.emit('buzzer'); } if (this.departing && this.doorTarget && t - this.tc > 2) { this.doorTarget = 0; this.emit('close'); } if (this.departing && !this.doorTarget && this.doors < .005 && t - this.tc > 5) this.depart(t); if (!this.departing && this.doors < .01 && this.opened === undefined && t > L) this.depart(t); }
  depart(t) { const c = this.tr.stops.find(c => c[0] > this.k), to = c ? c[0] : this.after(), s0 = this.s, s1 = S0(this.route, to), D = s1 - s0, vm = Math.min(18.5, this.spec.vmax / 3.6), Tmin = Math.max(D / vm + vm / .95, 2 * Math.sqrt(D / .95) * 1.02), T = c ? clamp(c[1] - t, Tmin, Tmin * 1.8) : Tmin * 1.1; this.run = { s0, s1, e: 0, T, to }; this.state = 'run'; this.departing = false; this.said = false; this.emit('depart', to); }
  autopilot(dt, t) { const A = this.auto, d = A.s1 - this.s, vt = Math.min(this.route.vmaxAt(this.s + 20), Math.sqrt(Math.max(0, 2 * .85 * d)), 18); this.v += clamp(vt - this.v, -1.1 * dt, .95 * dt); this.v = Math.max(this.v, d > .2 ? .25 : 0); this.s += this.v * dt; if (!this.said && d < 240) { this.said = true; this.emit('approach', A.to); } if (d < .15) this.stopAt(A.to, t); }
  manual(dt, t) {
    const g = 9.81 * this.route.pos(this.s).gr, v = this.v; let cmd = this.eb ? -2.1 : this.notch > 0 ? this.notch / 4 * 1.2 * Math.min(1, 9 / Math.max(1, v)) : this.notch / 5 * 1.25; if (this.doors > .02 && cmd > 0) { cmd = 0; this.msg = 'Traction is locked while the doors are open.'; } if (v * 3.6 > this.spec.vmax) cmd = Math.min(cmd, 0);
    this.cmd = (this.cmd || 0) + clamp(cmd - (this.cmd || 0), -dt * (this.eb ? 4 : 1.6), dt * 1.3); let a = this.cmd - (v > .01 ? .025 + .00022 * v * v : 0) - g; if (v < .02 && this.cmd <= Math.abs(g) + .03) { a = 0; this.v = 0; } else this.v = Math.max(0, v + a * dt); this.s += this.v * dt; if (this.eb && this.v === 0 && this.notch <= 0) { this.eb = false; this.notch = -2; }
    // signal and overspeed protection
    const lim = this.route.vmaxAt(this.s + this.len / 2); this.limit = Math.round(lim * 3.6 / 5) * 5; this.over = this.v > lim + 1.1; if (this.v > lim + 4.2 && !this.eb) { this.eb = true; this.msg = 'Overspeed. Emergency brake applied.'; this.emit('eb'); } const nose = this.s + this.len / 2; if (this.sig && this.pn !== undefined && this.pn < this.sig.s && nose >= this.sig.s && this.sig.aspect === 'red') { this.eb = true; this.msg = 'You passed a red signal. Emergency brake applied.'; this.emit('eb'); } this.pn = nose;
    const i = this.nextIdx(), S = this.route.stops, near = S.findIndex(q => Math.abs(q.s - this.s) < 4); if (this.v === 0 && near >= 0 && near !== this.k && this.state !== 'dwell') { this.k = near; this.state = 'dwell'; this.since = t; this.opened = false; const e = this.s - S[near].s, pts = Math.max(0, Math.round(100 - Math.abs(e) * 32)); this.score.stops++; this.score.sum += pts; this.score.last = { e, pts, name: S[near].name }; this.msg = `Stopped ${Math.abs(e) < .15 ? 'exactly on the mark' : Math.abs(e).toFixed(1) + ' m ' + (e < 0 ? 'short of' : 'past') + ' the mark'}. Open the doors.`; this.emit('stopped', near); }
    if (this.state === 'dwell' && Math.abs(this.v) > .3) { this.state = 'run'; this.said = false; this.msg = ''; this.emit('depart', i); } if (this.state !== 'dwell' && !this.said && S[i].s - this.s < 240 && S[i].s > this.s) { this.said = true; this.emit('approach', i); } if (this.state !== 'dwell' && this.s > S[i].s + 5 && i > this.k) { this.k = i; this.msg = `You ran past ${S[i].name}. Continue to the next station.`; }
    if (this.s > this.route.stops.at(-1).s + 6) { this.v = 0; this.s = this.route.stops.at(-1).s + 6; }
  }
  setNotch(n) { if (this.eb) return; this.notch = clamp(n, -5, 4); this.msg = this.msg.startsWith('Traction') ? '' : this.msg; }
  emergency() { this.eb = true; this.notch = -5; this.emit('eb'); }
  toggleDoors() { if (this.v > .05) { this.msg = 'Stop the train before opening the doors.'; return; } if (this.doorTarget) { this.emit('buzzer'); this.tcl = setTimeout(() => { this.doorTarget = 0; this.emit('close'); this.msg = 'Doors closed. Ready to depart.'; }, 1500); } else if (this.state === 'dwell') { this.doorTarget = 1; this.emit('open'); this.msg = ''; } else this.msg = 'Doors only open at a platform.'; }
  release() { clearTimeout(this.tcl); const t = this.tr; t.v = this.v; t.dwell = this.state === 'dwell'; this.live.free(t, this.s, this.doors > .3); }
}
const S0 = (r, i) => r.stops[i].s;
// block signalling: red when the block ahead is occupied, yellow before a red
export function aspects(sigs, occ) { const n = sigs.length; for (let i = 0; i < n; i++) { const a = sigs[i].s, b = i + 1 < n ? sigs[i + 1].s : a + 600; sigs[i].aspect = occ.some(o => o[1] > a && o[0] < b) ? 'red' : 'green'; } for (let i = 0; i < n - 1; i++) if (sigs[i].aspect === 'green' && sigs[i + 1].aspect === 'red') sigs[i].aspect = 'yellow'; }
