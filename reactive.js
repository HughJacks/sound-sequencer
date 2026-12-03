// Reactive sound: nothing in the script asks for it. It is worked out from the timeline of any piece, so every script
// and sheet gets it as is. Everything sits on one musical grid of bars (grid()):
//   tempo    the piece's bpm (piece.bpm, a sheet's bpm, default BPM), leaning very subtly toward the reading pace (bpmFor,
//            ±2%) and gliding there slowly over many bars (GLIDE), so the beat and the words drift together, never jump
//   changes  every split and join lands on a downbeat; before a split the bar is dropped: the drums stop and come back
//            on it (and the script's last bar is dropped the same way, to end); before a join the kick doubles (8th notes) for a bar and lands on it
//   tracks   the script's sound (kit.js): each thread that's on plays its tracks' sequences, as samples, on the host
//            or on that thread's phones (while their row shows something); the host's thread A hits duck the other
//            threads' layers as deep as each reads fast (sidechain(): the reading is heard per thread, not in the
//            tempo); the swing builds the longer nothing changes
//   tick     the start of a row, on beat one, where that row shows something; a row showing something on both the host
//            and the phones ticks on one of them, taking turns (tickSide), so the two ticks are heard apart
// grid() and events() are pure: the same cues and seed give the same results on every screen.
import { kitOf, swingAt, sampleOf, samplesOf, doubler } from './kit.js';
export const BPM = 124; // a piece's tempo unless it says (piece.bpm)
const GLIDE = 0.05; // each bar the tempo moves this much of the way to where the reading pace pulls it (slow: ~14 bars to go half way)
// The tempo the reading pulls toward, very subtly: 600 wpm is ×1.014 and 150 wpm ×0.986, kept within ±2%. The reading
// pace is mostly heard per thread instead, in the sidechain (sidechain()).
export const bpmFor = (wpm, base = BPM) => base * Math.max(0.98, Math.min(1.02, (wpm / 300) ** 0.02));
// How hard the kick ducks a thread's layer, by that thread's reading pace: barely at 100 wpm, a deep pump at 600.
export const sidechain = wpm => (wpm == null ? 0.3 : Math.max(0.05, Math.min(0.9, (wpm - 100) / 550)));

// The files a screen loads through Web Audio: the tick and the samples of its tracks (phones' or the host's).
export const soundsFor = (channel, kit = kitOf()) => [...new Set([sampleOf(kit.ticks[side(channel)].code), ...kit.tracks.filter(x => x.on === side(channel)).flatMap(samplesOf)])];
const side = channel => (channel === 'small' ? 'phones' : 'host');

// A cue's RSVP words (a unique-for-everyone row: the first item's, as the grid; every item fills the same time).
const wordsOf = x => x?.words ?? x?.eachWords?.[0];
const idsAt = (cues, t) => cues.find(c => c.t === t).ids;

// Thread k's reading pace at t (wpm), or null when it isn't reading.
function wpmOf(cues, k, t) {
  const c = cues.find(c => c.ids[c.lane] === k && c.t <= t && t < c.end), w = wordsOf(c?.small) ?? wordsOf(c?.big);
  if (!w?.length) return null;
  const x = w.findLast(w => c.t + w.t <= t) ?? w[0];
  return (60 * (x.n ?? 1)) / x.dur; // a flash of n words
}

// The bars of the whole piece: { t, dur, bpm, ids (threads on), n (bar since the last change), k (stretch), drop
// (silent: the bar before a split), double (the kick in 8ths: the bar before a join), and how its tempo came about:
// base (the piece's bpm) × target/base (pulled by pace, the threads' mean wpm) × glided/target (the glide) ×
// bpm/glided (the fit: squeezed or stretched to whole bars between changes) = bpm, swing (0–1: how far into each track's swing it is), wpm: [per thread or null] }.
// A stretch (between changes) is a whole number of bars: walked with the glide, then stretched or squeezed evenly to fit.
export function grid(cues, length, base = BPM, kit = kitOf()) {
  // every row starts on a downbeat: bars are fitted whole between every two cue starts (a row's own length, in whole
  // bars at the tempo walked); n and k count from the last change (a split or join) as before
  const starts = [...new Set(cues.map(c => c.t))].sort((a, b) => a - b).filter(t => t < length - 1e-6);
  const bars = [];
  let bpm = base, target = base, k = -1, n = 0;
  starts.forEach((a, si) => {
    const end = starts[si + 1] ?? length, ids = idsAt(cues, a), own = [];
    if (!si || ids.join() !== idsAt(cues, starts[si - 1]).join()) { k++; n = 0; }
    for (let t = a; t < end - 1e-6; ) {
      const wpm = [0, 1, 2, 3].map(i => (ids.includes(i) ? wpmOf(cues, i, t) : null)), read = wpm.filter(w => w);
      const pace = read.length ? read.reduce((s, w) => s + w, 0) / read.length : null;
      if (pace) target = bpmFor(pace, base);
      bpm += (target - bpm) * GLIDE;
      own.push({ t, dur: 240 / bpm, ids, k, wpm, base, pace, target, glided: bpm });
      t += 240 / bpm;
    }
    // fit whole bars into the row: the nearer of one fewer or as walked
    const sum = own.reduce((s, b) => s + b.dur, 0);
    if (own.length > 1 && sum - (end - a) > own.at(-1).dur / 2) own.pop();
    const scale = (end - a) / own.reduce((s, b) => s + b.dur, 0); // shortcut: a row off the measure can bend the tempo; rows snap to measures (sheet.js)
    let t = a;
    for (const b of own) { b.t = t; b.dur *= scale; t += b.dur; }
    const next = starts[si + 1] != null ? idsAt(cues, end) : null, change = next && next.join() !== ids.join();
    own.forEach(b => { b.n = n++; b.bpm = 240 / b.dur; b.drop = false; b.double = false; b.swing = swingAt(kit, b.n); bars.push(b); });
    if (change) {
      const split = next.some(i => !ids.includes(i)); // a split: something new is coming; else a join (only threads ending)
      own.at(-1).drop = split && kit.drop;
      own.at(-1).double = !split && kit.double;
    }
    bpm = own.at(-1)?.bpm ?? bpm;
  });
  if (bars.length && kit.end) Object.assign(bars.at(-1), { drop: true, double: false }); // the script ends as before a split: its last bar dropped
  return bars;
}

// A 16th step's time in a bar (0…15), swung: the off 16ths late, by the track's swing as far as the bar has got into it.
export const stepAt = (b, s, swing = 0) => b.t + (s + (s % 2 ? swing * b.swing : 0)) * (b.dur / 16); // swing: the track's (kit.js)
// Which tick each row start fires: 'host' or 'phones' where only one shows something; where both do, they take turns
// (the host first). A Map of row start → side.
export function tickSide(cues) {
  const out = new Map();
  let turn = 0;
  for (const t of [...new Set(cues.map(c => c.t))].sort((a, b) => a - b)) {
    const at = cues.filter(c => c.t === t), big = at.some(c => c.big), small = at.some(c => c.small);
    if (big || small) out.set(t, big && small ? (turn++ % 2 ? 'phones' : 'host') : big ? 'host' : 'phones');
  }
  return out;
}
const forkAfter = (bars, b) => bars.find(d => d.drop && d.t > b.t)?.t ?? Infinity;
export const barAt = (bars, t) => bars.findLast(b => b.t <= t) ?? bars[0];

// What a track plays in bar b: [{ s (step 0–15), src, gain, len? (seconds: a note's length) }].
const playsIn = (x, b) => {
  const at = (b.n % x.bars) * 16;
  return x.kind === 'notes'
    ? x.notes.filter(n => n[0] >= at && n[0] < at + 16).map(([s, p, l]) => ({ s: s - at, src: sampleOf(x.code, p), gain: x.gain, len: (l * b.dur) / 16 }))
    : x.steps.slice(at, at + 16).flatMap((v, s) => (v > 0 ? [{ s, src: sampleOf(x.code), gain: v * x.gain }] : []));
};

// The events for one screen, sorted by time: { t (show seconds), src (a sample), gain, len? (a note: cut off there,
// and before the bar before a fork), bus? and duck? (the host's: the thread's layer, and how deep thread A's hit
// ducks the others), lane?, lanes? }. An event with a lane is that thread's: a listener plays it only if it's on that
// thread (phone.js). channel: 'small' (listeners: the tick and the phones' tracks) or 'big' (the host's).
export function events(cues, channel, length, seed = 0, bars = grid(cues, length), kit = kitOf()) {
  const out = [], mark = c => ({ lane: c.lane, lanes: c.lanes, ids: c.ids, owner: c.owner });
  const side = tickSide(cues);
  if (channel === 'big') {
    for (const [t, k] of side) if (k === 'host') out.push({ t, src: sampleOf(kit.ticks.host.code), gain: kit.ticks.host.gain }); // the host's ticks: rows it shows something in
    const first = doubler(kit); // what doubles before a join
    for (const b of bars) {
      if (b.drop) continue;
      const duck = b.wpm.map((w, k) => (k ? sidechain(w) : 0)), fork = forkAfter(bars, b);
      for (const x of kit.tracks) {
        if (x.on !== 'host' || !b.ids.includes(x.thread)) continue;
        const plays = b.double && x === first ? Array.from({ length: 8 }, (_, i) => ({ s: i * 2, src: sampleOf(x.code), gain: (i % 2 ? 0.8 : 1) * x.gain })) : playsIn(x, b); // before a join: 8ths, into it
        for (const e of plays) { const t = stepAt(b, e.s, x.swing); out.push({ t, src: e.src, gain: e.gain, ...(e.len ? { len: Math.min(e.len, fork - t) } : {}), bus: x.thread, ...(x.thread === 0 ? { duck } : {}) }); }
      }
    }
    return mixed(out, kit.mix.host).sort((a, b) => a.t - b.t);
  }
  for (const c of cues) {
    if (!c.small) continue;
    if (side.get(c.t) === 'phones') out.push({ t: c.t, src: sampleOf(kit.ticks.phones.code), gain: kit.ticks.phones.gain, ...mark(c) }); // the tick: this row shows something here (on a downbeat)
    const words = wordsOf(c.small), mine = kit.tracks.filter(x => x.on === 'phones' && x.thread === c.ids[c.lane]);
    // while the row reads (from its first word to its last), or shows its picture or video
    const from = words?.length ? c.t + words[0].t : c.t, to = words?.length ? c.t + words.at(-1).t + words.at(-1).dur : c.end;
    for (const b of bars) {
      if (b.t + b.dur <= from || b.t >= to || b.drop) continue;
      const fork = forkAfter(bars, b); // silent in the bar before a fork, and nothing rings on into it
      for (const x of mine) for (const e of playsIn(x, b)) {
        const t = stepAt(b, e.s, x.swing);
        const len = Math.min(e.len ?? Infinity, fork - t);
        if (t >= from && t < to) out.push({ t, src: e.src, gain: e.gain, ...(len < Infinity ? { len } : {}), ...mark(c) });
      }
    }
  }
  return mixed(out, kit.mix.phones).sort((a, b) => a.t - b.t);
}
const mixed = (out, db) => (db ? out.map(e => ({ ...e, gain: e.gain * 10 ** (db / 20) })) : out); // the side's level
