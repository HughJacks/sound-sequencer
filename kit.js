// A script's sound (its `sound` field, edited live at /sound): the host's drums and the listeners' melodies, each a
// sound written in ChucK with a sequence; and how the music meets the script's changes (swing, drops, doubles).
// The ChucK is only for making the sounds: /sound renders each one to a sample (sounds/r/HASH.wav, sampleOf), and
// at show time every screen just plays samples in Web Audio (sound.js player). Nothing is random: the same script
// sounds the same every time. A script without a sound gets KIT.
//   tracks: [{ name, thread (0–3: plays while that thread is on), on ('host' | 'phones': the phones of that thread,
//             while their row shows something), kind, bars (BARS), gain, swing, code }], any number, of two kinds:
//     hits:   steps: bars×16 velocities 0–1 (0: off); code `fun void NAME(float g, UGen out) { … }`, rendered once
//     notes:  notes: [[step (0…bars×16−1), MIDI note, length in 16ths]]; code `fun void NAME(float g, float freq,
//             UGen out) { … }`, rendered once per note used (sampleOf(code, midi)), cut off at its length
//   A sequence starts again at every change (a split or a join): step (n % bars)×16 + s of bar n since it.
//   ticks: { host, phones }: each { gain, code }; no sequence, it plays on beat one of every row that shows something
//   mix: { host, phones }: each side's level in dB (the big speakers, the phones), over its tracks' gains
//   every track's swing (its off 16ths late by up to this share of a 16th); the script's: build (bars after a change
//   it takes every track to swing fully; 0: at once),
//   drop (the bar before a split silent), double (the bar before a join: thread A's first drum in 8ths), end (the
//   last bar silent)
export const BARS = [1, 2, 4, 8, 16];
// the tick: a sound like the others, but no sequence (the script's rows place it: reactive.js). By default the
// recorded wood block, played from sounds/tick.wav (put where ChucK can read it when /sound renders).
export const TICK_FILE = 'sounds/tick.wav';
const TICK = `// the tick: a wood block (the recording in tick.wav). Plays on beat one of every row that shows something.
fun void tick(float g, UGen out) {
  SndBuf b => out;
  "tick.wav" => b.read;
  g => b.gain;
  b.length() => now;
  b =< out;
}`;
const SWING = 0.2; // a track's swing unless it says
const KEYS = `// one soft note at freq, with a breath of its octave: a slow swell and a long fade (cut off at the note's length).
fun void melody(float g, float freq, UGen out) {
  SinOsc a => Gain env => out;
  SinOsc b => env;
  freq => a.freq;
  freq * 2 => b.freq;
  0.1 => b.gain;
  now => time t0;
  while (now - t0 < 3::second) {
    (now - t0) / second => float x;
    g * Math.min(1.0, x / 0.08) * Math.exp(-x * 3) => env.gain;
    1::ms => now;
  }
  env =< out;
}`;
// what a new track starts as
export const NEW = {
  hits: name => ({ name, kind: 'hits', bars: 1, gain: 0.5, steps: Array(16).fill(0), code: `// a short click of noise: g is how hard (0–1); play into out
fun void ${name}(float g, UGen out) {
  Noise n => BPF f => ADSR e => out;
  2000 => f.freq;
  2 => f.Q;
  g => n.gain;
  e.set(1::ms, 40::ms, 0.0, 1::ms);
  e.keyOn();
  45::ms => now;
  e =< out;
}` }),
  notes: name => ({ name, kind: 'notes', bars: 1, gain: 0.2, notes: [], code: `// a plucked note at freq (Hz): g is how hard (0–1); play into out
fun void ${name}(float g, float freq, UGen out) {
  TriOsc o => LPF f => ADSR e => out;
  freq => o.freq;
  freq * 4 => f.freq;
  g => o.gain;
  e.set(2::ms, 400::ms, 0.0, 1::ms);
  e.keyOn();
  450::ms => now;
  e =< out;
}` }),
};
// The harmony of the old melodies: Detroit Dorian, Am9 then D9, 8 bars each, as semitones from a note; a sequence of
// chord tones 1–5 (its `bars` repeated over 16) as notes, each `len` seconds-ish long (in 16ths at 124 bpm).
const CHORDS = [[0, 3, 7, 10, 14], [-7, -3, 0, 3, 7]];
function fromTones(steps, bars, note, len = 3) {
  const out = [];
  for (let b = 0; b < 16; b++) for (let s = 0; s < 16; s++) { const t = steps[(b % bars) * 16 + s]; if (t) out.push([b * 16 + s, note + CHORDS[Math.floor(b / 8) % 2][t - 1], Math.round(len / (60 / 124 / 4))]); }
  return out;
}
const at = (bars, hits) => { const s = Array(bars * 16).fill(0); for (const [i, g] of hits) s[i] = g; return s; };
const every = (bars, f) => Array.from({ length: bars * 16 }, (_, i) => f(i % 16, Math.floor(i / 16)));

export const KIT = {
  bpm: 144, // the tempo /sound listens at (scripts keep their own: sheet.js bpm)
  build: 16, drop: true, double: true, end: true,
  ticks: { host: { gain: 0.5, code: TICK }, phones: { gain: 0.5, code: TICK } },
  mix: { host: 0, phones: 0 },
  tracks: [
    { name: 'kick', on: 'host', kind: 'hits', thread: 0, bars: 4, gain: 1, steps: every(4, (s, b) => (s % 4 === 0 ? 1 : b === 3 && s === 14 ? 0.8 : 0)), code: `// four on the floor's kick: a sine falling from 168 Hz to 48 Hz. (Thread A's hits duck the other threads,
// as deep as they read fast: the sidechain.) g: how hard (0–1); play into out.
fun void kick(float g, UGen out) {
  SinOsc o => Gain a => out;
  now => time t0;
  while (now - t0 < 420::ms) {
    (now - t0) / second => float x;
    48 + 120 * Math.exp(-x * 32) => o.freq;
    g * Math.exp(-x * 7) * Math.min(1.0, x * 400) => a.gain;
    1::ms => now;
  }
  a =< out;
}` },
    { name: 'hat', on: 'host', kind: 'hits', thread: 1, bars: 1, gain: 0.5, steps: every(1, s => (s % 4 === 2 ? 1 : 0)), code: `// closed hat: high-passed noise, a short tap
fun void hat(float g, UGen out) {
  Noise n => HPF f => ADSR e => out;
  7200 => f.freq;
  g * 0.45 => n.gain;
  e.set(1::ms, 45::ms, 0.0, 1::ms);
  e.keyOn();
  50::ms => now;
  e =< out;
}` },
    { name: 'open', on: 'host', kind: 'hits', thread: 1, bars: 8, gain: 0.5, steps: at(8, [[7 * 16 + 14, 1]]), code: `// open hat: the same noise left ringing
fun void open(float g, UGen out) {
  Noise n => HPF f => ADSR e => out;
  7200 => f.freq;
  g * 0.45 => n.gain;
  e.set(1::ms, 320::ms, 0.0, 1::ms);
  e.keyOn();
  325::ms => now;
  e =< out;
}` },
    { name: 'clap', on: 'host', kind: 'hits', thread: 2, bars: 4, gain: 0.6, steps: every(4, (s, b) => (s === 4 || s === 12 ? 1 : b === 3 && s === 15 ? 0.5 : 0)), code: `// clap: three quick bursts of band-passed noise, then a tail
fun void clap(float g, UGen out) {
  Noise n => BPF f => Gain a => out;
  1400 => f.freq;
  1.3 => f.Q;
  now => time t0;
  while (now - t0 < 300::ms) {
    (now - t0) / second => float x;
    Math.exp(-(x - 0.03) * 22) => float env;
    if (x < 0.03) Math.exp(-(x % 0.01) * 350) => env;
    g * 1.6 * env => a.gain;
    1::ms => now;
  }
  a =< out;
}` },
    { name: 'shaker', on: 'host', kind: 'hits', thread: 3, bars: 1, gain: 0.35, steps: every(1, s => (s % 4 === 2 ? 1 : 0.57)), code: `// shaker: a soft swish of band-passed noise
fun void shaker(float g, UGen out) {
  Noise n => BPF f => ADSR e => out;
  6500 => f.freq;
  1.5 => f.Q;
  g * 1.2 => n.gain;
  e.set(8::ms, 70::ms, 0.0, 1::ms);
  e.keyOn();
  85::ms => now;
  e =< out;
}` },
    { name: 'ride', on: 'host', kind: 'hits', thread: 3, bars: 1, gain: 0.3, steps: every(1, s => (s % 4 === 0 ? 1 : 0)), code: `// ride: a washy cymbal from noise, no pitch (sine partials rang like a bell)
fun void ride(float g, UGen out) {
  Noise n => HPF hp => BPF f => Gain a => out;
  5000 => hp.freq;
  8000 => f.freq;
  0.6 => f.Q;
  now => time t0;
  while (now - t0 < 450::ms) {
    (now - t0) / second => float x;
    g * 0.9 * Math.min(1.0, x * 500) * Math.exp(-x * 8) => a.gain;
    1::ms => now;
  }
  a =< out;
}` },
    { name: 'rim', on: 'host', kind: 'hits', thread: 3, bars: 2, gain: 0.4, steps: every(2, (s, b) => ([3, 6, 11, 14].includes(s) && !(b === 1 && s === 6) ? 1 : 0)), code: `// rim shot: a dry woody click, not a tone: a noise burst through a narrow band and a short low knock
fun void rim(float g, UGen out) {
  Noise n => BPF f => ADSR e => out;
  SinOsc knock => ADSR k => out;
  1800 => f.freq;
  4 => f.Q;
  g * 1.5 => n.gain;
  420 => knock.freq;
  g * 0.35 => knock.gain;
  e.set(0.3::ms, 18::ms, 0.0, 1::ms);
  k.set(0.3::ms, 12::ms, 0.0, 1::ms);
  e.keyOn();
  k.keyOn();
  25::ms => now;
  e =< out;
  k =< out;
}` },
  // each thread its own place in a 2-bar phrase, so they answer each other (A and B from A4, C and D an octave lower)
  ...[[0, [[0, 3], [22, 2]], 69], [1, [[8, 5]], 69], [2, [[16, 1]], 57], [3, [[28, 4]], 57]].map(([thread, hits, note]) => ({ name: 'melody', thread, on: 'phones', kind: 'notes', bars: 16, gain: 0.09, notes: fromTones(at(2, hits), 2, note, 3), code: KEYS })),
  ],
};

const num = (v, d, lo, hi) => (Number.isFinite(+v) && v !== '' && v != null ? Math.max(lo, Math.min(hi, +v)) : d);
const steps = (s, bars) => Array.from({ length: bars * 16 }, (_, i) => +(s?.[i] ?? 0) || 0);
const KINDS = ['hits', 'notes'];
export const ROLL = 25, ROLL_TOP = 108; // the editor shows a notes track's ROLL notes (two octaves) from its `low`
// A script's sound, whole: its own tracks, or KIT's (a sound saved before tracks: its drums and melodies put into
// KIT's by name and thread, its one swing every track's).
export function kitOf(sound = {}) {
  const track = x => {
    if (!x || typeof x.code !== 'string') return null;
    const kind = KINDS.includes(x.kind) ? x.kind : 'hits', bars = BARS.includes(+x.bars) ? +x.bars : 1, n = bars * 16;
    const t = { name: String(x.name || nameOf(x.code) || 'sound'), thread: Math.max(0, Math.min(3, Math.round(+x.thread) || 0)), on: x.on === 'phones' ? 'phones' : 'host', kind, bars,
      gain: num(x.gain, 0.5, 0, 2), swing: num(x.swing, num(sound.swing, SWING, 0, 0.6), 0, 0.6), code: x.code };
    if (kind === 'hits') t.steps = steps(x.steps, bars);
    else {
      t.notes = (Array.isArray(x.notes) ? x.notes : []).map(([s, p, l]) => [Math.round(+s), Math.round(+p), Math.max(1, Math.round(+l) || 1)]).filter(([s, p]) => s >= 0 && s < n && p >= 24 && p <= 108);
      t.low = Math.round(num(x.low, t.notes.length ? Math.min(...t.notes.map(n => n[1])) - 2 : 55, 24, ROLL_TOP - ROLL + 1)); // the editor's view: the lowest of its ROLL rows
    }
    return t;
  };
  const old = () => KIT.tracks.map(d => {
    if (d.kind === 'hits') return { ...d, ...sound.drums?.find(x => x.name === d.name) };
    const m = sound.melody?.find(x => x.thread === d.thread);
    return m ? { ...d, gain: m.gain ?? d.gain, notes: fromTones(steps(m.steps, BARS.includes(+m.bars) ? +m.bars : 2), BARS.includes(+m.bars) ? +m.bars : 2, num(m.note, 69, 24, 108), num(m.len, 3, 0.05, 8)) } : d;
  });
  return {
    bpm: num(sound.bpm, KIT.bpm, 40, 300),
    build: num(sound.build, KIT.build, 0, 64),
    ticks: Object.fromEntries(['host', 'phones'].map(k => { const t = sound.ticks?.[k] ?? sound.tick; return [k, { gain: num(t?.gain, 0.5, 0, 2), code: typeof t?.code === 'string' ? t.code : TICK }]; })), // (an older sound's one tick: both)
    mix: { host: num(sound.mix?.host, 0, -60, 12), phones: num(sound.mix?.phones, 0, -60, 12) },
    drop: sound.drop ?? KIT.drop, double: sound.double ?? KIT.double, end: sound.end ?? KIT.end,
    tracks: (Array.isArray(sound.tracks) ? sound.tracks : old()).map(track).filter(Boolean),
  };
}
// The samples a track plays: one (hits), or one per note used (notes).
export const samplesOf = x => (x.kind === 'notes' ? [...new Set(x.notes.map(n => n[1]))].map(p => sampleOf(x.code, p)) : [sampleOf(x.code)]);
// The track whose hits go in 8ths the bar before a join: thread A's first hits on the host.
export const doubler = kit => kit.tracks.find(x => x.thread === 0 && x.on === 'host' && x.kind === 'hits');

// How far into its swing bar n since the last change is (0–1): each track swings its own amount times this.
export const swingAt = (kit, n) => (kit.build ? Math.min(1, n / kit.build) : 1);

// The sample a sound renders to (/sound renders it; the server keeps it): named by a hash of its code, so a changed
// sound is a new file and screens never play a stale one. FNV-1a (no crypto.subtle: phones load over plain http).
export const hashOf = code => { let h = 0x811c9dc5, g = 0x9e3779b9; for (let i = 0; i < code.length; i++) { h = Math.imul(h ^ code.charCodeAt(i), 16777619); g = Math.imul(g ^ code.charCodeAt(i), 2246822519); } return (h >>> 0).toString(36) + (g >>> 0).toString(36); };
export const sampleOf = (code, midi) => `sounds/r/${hashOf(midi == null ? code : `${code}\n// note ${midi}`)}.wav`; // a note: rendered at that pitch
export const nameOf = code => /fun\s+void\s+(\w+)\s*\(/.exec(code)?.[1]; // the function a sound's code plays
