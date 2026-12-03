// A script: the editor's form of a piece (editor.html), saved as public/sheets/NAME.json and played with ?script=NAME.
// Rows run one after another; each row lasts `dur` seconds. Threads are columns, each with a big and a small cell
// per row; thread 0 (A) is on throughout. Each other thread comes out of its `parent` (a thread before it; A if none)
// and is on over its `spans`, any number of [from row, to row): it starts at `from` (taking a share of its parent's
// phones) and joins back into its parent at `to` (null: it runs to the end). While two or more threads are on, each
// row is a fork across them (timeline.js assign says which phones are where). A row with `each` gives every phone its own item from a list (unique for everyone).
//
//   { threads: [{}, { parent: 0, spans: [[3, 6], [9, null]] }, …],   (older sheets: { spawn, join? } = one span) rows: [{ dur, cells: [{ big, small }, …per thread], each? }] }
//   cell: null | { kind: 'text', text, font? ('serif': Adobe Garamond Pro; else Neue Haas), speed? (SPEEDS), show?: n, showBy?: 'chars' (n words,
//         or up to n characters, on screen at once; default 1 word) } | { kind: 'image', src } | { kind: 'video', src, from, sound? (true: its audio plays) }
//   each: { kind: 'text' | 'image', items: [...], big: cell, font?, speed?, show?, showBy? }
// A row may carry `group` (an id in the sheet's `groups`: { id: { name } }): a named folder of rows, for organizing a
// long piece in the editor. Only the editor reads it; it changes nothing that plays (no timing, no threads).
// All text is RSVP, at its speed (SPEEDS), looped whole to fill the row; or with no speed at the pace that fills it.
// A row lasts a whole number of measures at the sheet's `bpm` (default reactive.js BPM): kept in seconds, snapped
// (snap) as it's played and as the editor shows it, so every row starts on a downbeat.
import { beat, fork } from './timeline.js';
import { BPM } from './reactive.js';
import { schedule, tokens, BREAK } from './rsvp.js';

export const NAMES = 'ABCD'; // at most 4 threads: style.css colours a–d
export const UNIQUE_MIN = 26; // an `each` list needs more items than phones in the room (25)
export const words = text => tokens(text).filter(w => w !== BREAK).length;
export const wpmFor = (text, dur) => (dur > 0 ? (words(text) * 60) / dur : 0);
export const durFor = (text, wpm) => (wpm > 0 ? (words(text) * 60) / wpm : 0);
const chunkOf = x => (x?.show > 1 ? { chunk: { n: x.show, by: x.showBy ?? 'words' } } : {});
const bar = bpm => 240 / (bpm || BPM); // a measure (4 beats) in seconds
// A text's speed: one of six, in whole words per beat, so words and drums fall into a pattern together instead of
// drifting: at 124 bpm xs 124 wpm, s 248, m 372, f 496, xf 620, xxf 744. No speed (fit): the slowest of them that
// reads the text once in the row (xxf if none does).
export const SPEEDS = { xs: 1, s: 2, m: 3, f: 4, xf: 5, xxf: 6 };
// How a text is read in a row of `dur` seconds: { speed (fit: the one chosen), wpm, loops (whole passes that fit, at least 1), text (looped: a |
// between passes), needs (measures one pass takes, when it doesn't fit: it's cut off at the row's end) }. Time left
// after the last whole pass holds the last word (rsvp.js wordAt).
export function reading(text, dur, bpm, speed) {
  speed = SPEEDS[speed] ? speed : Object.keys(SPEEDS).find(k => durFor(text, SPEEDS[k] * (bpm || BPM)) <= dur + 1e-6) ?? 'xxf';
  const wpm = SPEEDS[speed] * (bpm || BPM), pass = durFor(text, wpm);
  const loops = pass > 0 ? Math.max(1, Math.floor(dur / pass + 1e-6)) : 1;
  return { speed, wpm, loops, text: Array(loops).fill(text).join(` ${BREAK} `), ...(pass > dur + 1e-6 ? { needs: Math.ceil(pass / bar(bpm) - 1e-6) } : {}) };
}
export const snap = (dur, bpm) => Math.max(1, Math.round(dur / bar(bpm))) * bar(bpm);
// a thread's spans, also from an older sheet's spawn/join
export const spans = t => t.spans ?? [[t.spawn ?? 0, t.join ?? null]];
// the thread k came out of: its parent, or for an older sheet (no parent) the old rule: of the threads on just before
// it spawned, the one at k mod their count (2 threads becoming 4: C out of A, D out of B), so phones still split evenly
export const parentOf = (doc, k) => {
  const t = doc.threads[k];
  if (t.parent != null || !k) return t.parent ?? 0;
  const at = spans(t)[0][0] - 1, on = doc.threads.map((_, j) => j).filter(j => j < k && (at < 0 ? j === 0 : isOn(doc, j, at)));
  return on[k % on.length];
};
// is thread k on in row i: A always; another inside one of its spans, and only while the thread before it is on
// (parallelism: C exists only while A and B both do, D while A, B and C do), whatever its spans say
export const isOn = (doc, k, i) => k === 0 || (isOn(doc, k - 1, i) && spans(doc.threads[k]).some(([a, b]) => a <= i && (b == null || i < b)));

// A cell as a beat's channel, for a row of `dur` seconds.
function channel(cell, dur, label, bpm) {
  if (cell?.kind === 'text' && words(cell.text)) { const r = reading(cell.text, dur, bpm, cell.speed); return { rsvp: r.text, from: r.wpm, to: r.wpm, label, ...chunkOf(cell), ...(cell.font ? { font: cell.font } : {}) }; }
  if (cell?.kind === 'image' && cell.src) return { image: cell.src };
  if (cell?.kind === 'video' && cell.src) return { video: cell.src, from: cell.from ?? 0, to: (cell.from ?? 0) + dur, ...(cell.sound ? { sound: true } : {}) };
  return undefined;
}

export function toPiece(doc) {
  const beats = doc.rows.flatMap((r, at) => (r.dur > 0 ? [{ row: { ...r, dur: snap(r.dur, doc.bpm) }, at }] : [])).map(({ row, at }) => {
    if (row.each) { // one beat for everyone; each phone shows its own item (phone.js picks by slot)
      const items = row.each.items.filter(s => s.trim());
      const small = row.each.kind === 'image' ? { each: items, kind: 'image' }
        : { each: items, kind: 'text', eachWords: items.map(s => { const r = reading(s, row.dur, doc.bpm, row.each.speed); return schedule(r.text, r.wpm || 1, undefined, chunkOf(row.each).chunk); }), ...(row.each.font ? { font: row.each.font } : {}) };
      return beat({ dur: row.dur, big: channel(row.each.big, row.dur, undefined, doc.bpm), small });
    }
    const on = doc.threads.map((t, k) => k).filter(k => isOn(doc, k, at));
    const one = k => beat({ dur: row.dur, big: channel(row.cells[k]?.big, row.dur, on.length > 1 ? NAMES[k] : undefined, doc.bpm), small: channel(row.cells[k]?.small, row.dur, undefined, doc.bpm) });
    return on.length === 1 ? one(on[0]) : { ...fork(...on.map(one)), ids: on, parents: on.map(k => parentOf(doc, k)) };
  });
  return { beats, bpm: doc.bpm, ...(doc.audio ? { audio: doc.audio } : {}) }; // audio: a soundtrack, the show's clock
}

// A new sheet: one thread, one empty row.
export const blank = () => ({ threads: [{}], rows: [{ dur: +snap(4).toFixed(3), cells: [{ big: null, small: null }] }] });
