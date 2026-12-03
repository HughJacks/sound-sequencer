// The script language. A piece is a list of beats and forks; compile() turns it into a fixed timeline,
// so what any screen shows is a pure function of the time. Times are in seconds.
//
// A beat has two channels: big (the projector) and small (phones). Each is {text}, {image}, {video, from, to}
// or {rsvp: text, from: wpm, to: wpm, chunk?: {n, by}} (one word, or a chunk, at a time, the pace moving from
// `from` to `to`; see rsvp.js).
import { schedule, length } from './rsvp.js';

export function beat({ dur, big, small }) {
  for (const x of [big, small]) if (x?.rsvp != null) x.words = schedule(x.rsvp, x.from, x.to, x.chunk);
  dur ??= big?.video ? big.to - big.from : small?.video ? small.to - small.from
    : Math.max(length(big?.words ?? []), length(small?.words ?? [])) || undefined; // an rsvp beat lasts as long as its words
  if (!(dur > 0)) throw new Error('a beat needs dur > 0 (or a video with from/to): ' + JSON.stringify({ big, small }));
  return { dur, big, small };
}

// Each argument is one thread: a beat or a list of beats. Phones are split evenly across the threads. A sheet's forks
// also name their threads (ids: which thread each argument is; parents: the thread each was spawned from), so a
// thread keeps its phones from one fork to the next, and gives them back to its parent when it ends (sheet.js).
export const fork = (...threads) => ({ fork: threads });

// The same RSVP text on both channels, from `from` to `to` wpm.
export const rsvp = (text, from, to = from) => beat({ big: { rsvp: text, from, to }, small: { rsvp: text, from, to } });

export function compile(piece) {
  const cues = [];
  const run = (list, t, lane, lanes, f) => {
    for (const n of [list].flat(Infinity)) {
      if (n.fork) {
        // shortcut: one level of fork, upgrade if a thread ever needs to fork again
        if (lanes > 1) throw new Error('forks inside forks are not supported');
        t = Math.max(...n.fork.map((th, i) => run(th, t, i, n.fork.length, n))); // join = the longest thread's end
      } else {
        // ids: the threads on, in lane order (thread 0 alone outside a fork); parents: whom each was spawned from
        const ids = f?.ids ?? [...Array(lanes).keys()], parents = f?.parents ?? ids.map(() => 0);
        cues.push({ id: cues.length, t, end: t + n.dur, lane, lanes, ids, parents, big: n.big, small: n.small });
        t += n.dur;
      }
    }
    return t;
  };
  const length = run(piece, 0, 0, 1);
  assign(cues);
  return { cues, length };
}

// Which thread each phone is on. A phone's thread follows from its seat (its slot, timeline's reseat) alone, so every
// phone works it out by itself: we follow every seat 0…SEATS-1 through the piece. All start on thread 0. When threads
// start, each new one takes an even share of its parent's phones (every other one, by seat, so any number of phones
// splits evenly); when one ends, its phones go back to its parent (or, if that's off too, the nearest one on above it).
// Each cue gets `owner` (seat → thread id, for the stretch it's in; shared by all its cues), `from` (a thread that
// started there → the thread it came out of) and `into` (one that ended → the thread it went back into).
export const SEATS = 1024; // seats past this wrap round
function assign(cues) {
  let owner = new Uint8Array(SEATS), on = [0], from = {}, into = {};
  const parent = {};
  for (const t of [...new Set(cues.map(c => c.t))].sort((a, b) => a - b)) {
    const here = cues.filter(c => c.t === t), { ids, parents } = here[0];
    ids.forEach((k, i) => (parent[k] = parents[i]));
    if (ids.join() !== on.join()) {
      const up = k => { while (!ids.includes(k) && k !== 0) k = parent[k] ?? 0; return k; }; // the nearest thread on
      const next = Uint8Array.from(owner);
      into = {};
      for (const e of on) if (!ids.includes(e)) into[e] = up(parent[e] ?? 0);
      for (let s = 0; s < SEATS; s++) if (next[s] in into) next[s] = into[next[s]];
      from = {};
      // parents before their children (a parent has the lower id: sheet.js), so a thread starting out of one that
      // starts here too shares that one's new phones
      const started = ids.filter(k => !on.includes(k)).sort((a, b) => a - b);
      for (const k of started) from[k] = up(parent[k] ?? 0);
      for (const p of [...new Set(started.map(k => from[k]))].sort((a, b) => a - b)) {
        const group = [p, ...started.filter(k => from[k] === p)];
        let j = 0;
        for (let s = 0; s < SEATS; s++) if (next[s] === p) next[s] = group[j++ % group.length];
      }
      [owner, on] = [next, ids];
    }
    for (const c of here) Object.assign(c, { owner, from, into }); // (a fork's later beats: the stretch they're in)
  }
}

// The stretch at show time t, as its first cue (ids, owner, from, into): before the start the piece's first, after the
// end thread A alone.
const ALONE = { ids: [0], parents: [0], owner: new Uint8Array(SEATS), from: {}, into: {}, lanes: 1 };
export const stretchAt = (cues, t) => cues.find(c => c.t <= Math.max(0, t ?? 0) && Math.max(0, t ?? 0) < c.end) ?? ALONE;
// The lane (place in its fork) of a phone with this seat, for a cue (or a sound event carrying its cue's ids, owner).
export const laneOf = (seat, c) => c.ids.indexOf(c.owner[seat % SEATS]);
// The thread id a seat is on, for a cue.
export const threadOf = (seat, c) => c.owner[seat % SEATS];

// A video use's name in the build (build.js, public/built/media.json): the source and the part of it played.
export const clipKey = x => `${x.video}|${x.from ?? 0}|${x.to ?? ''}` + (x.sound ? '|sound' : ''); // with its sound: its own copy

export const at = (cues, t, channel) => t == null ? [] : cues.filter(c => c[channel] && c.t <= t && t < c.end);

// The piece: a script, public/sheets/NAME.json (written by the editor, played through sheet.js toPiece), for
// ?script=NAME (older links: ?sheet=NAME), or else DEFAULT. Names only letters, digits, - and _. search: the page's
// query, or the server's piece (phones).
export const DEFAULT = 'Script';
export const SOUND_FILE = 'sheets/shared/sound.json'; // the sound every script plays (kit.js), edited at /sound
export async function loadPiece(search = location.search) {
  const q = new URLSearchParams(search), n = q.get('script') || q.get('sheet') || DEFAULT;
  if (!/^[\w-]+$/.test(n)) throw new Error(`script name: ${n}`);
  const [r, sound] = await Promise.all([fetch(`sheets/${n}.json`, { cache: 'no-store' }), fetch(SOUND_FILE, { cache: 'no-cache' }).then(r => (r.ok ? r.json() : undefined)).catch(() => undefined)]);
  if (!r.ok) throw new Error(`script ${n}: ${r.status}`);
  return { ...(await import('./sheet.js')).toPiece(await r.json()), sound }; // the sound: every script's (/sound)
}

// The slot a phone picks its thread by (assign above). The server may change a phone's slot at any time (another phone
// left for good, server.js), but a phone only ever changes thread at a split or a join: so its seat takes the slot only
// outside the show and when the threads change. seat = { slot, lanes }; lanes: what the threads are now (a cue's
// owner, one per stretch), null outside the show.
export const reseat = (seat, slot, lanes) => (lanes == null || lanes !== seat?.lanes ? { slot, lanes } : seat);
