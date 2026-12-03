// /sound#KEY: the sound every script plays (kit.js), edited live with the script editor's sync (share.js, as the
// sheet `_sound`): any number of tracks per thread, each a sequence (hits, or notes on a piano roll) and a sound in
// ChucK. Each sound is rendered here (WebChucK, offline) to samples whenever its code changes (a notes track: one per
// note it uses) and sent to the server (/api/sample): screens only ever play the samples. Two ways to listen: a loop
// (every track, round and round) and a demo (a made-up show: threads splitting and joining).
import { kitOf, BARS, hashOf, sampleOf, samplesOf, nameOf, doubler, NEW, ROLL, ROLL_TOP, TICK_FILE } from './kit.js';
import { NAMES, toPiece } from './sheet.js';
import { compile } from './timeline.js';
import { grid, events, BPM } from './reactive.js';
import { audio, unlock, player, bus, output } from './sound.js';
import { share } from './share.js';

const $ = id => document.getElementById(id);
const key = location.hash.slice(1);
let kit = kitOf();
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

// the track list sticks just under the header, however many lines the header wraps to
new ResizeObserver(([e]) => document.body.style.setProperty('--head', e.target.offsetHeight + 'px')).observe(document.querySelector('header'));
const status = (text, ok = true) => { $('status').textContent = text.replace('live · ', ''); $('status').title = text; $('status').className = ok ? '' : 'err'; };
let first = true;
// someone else's change: the page drawn again if tracks came or went or moved (shape), else just brought up to date
const shape = () => kit.tracks.map(x => [x.thread, x.on, x.kind, x.bars].join()).join('|');
const live = key ? share({ name: '_sound', key, onDoc: d => { const was = shape(); kit = kitOf(Array.isArray(d.tracks) ? d : {}); if (first || was !== shape()) { first = false; render(); } else refresh(); }, onStatus: status }) : null;
if (!key) status('not saved: open with the host key (#…) to edit live', false);
function changed(whole) { // every change: shared, then shown (whole: the page drawn again, for a track added or taken away)
  kit = kitOf(kit); // sequences fitted to their bars, numbers kept in range
  live?.save(JSON.parse(JSON.stringify(kit)));
  whole ? render() : refresh();
}

// ---- the page: every track at a glance on the left (pick one); the one picked, on the right, to edit ----
let sel = localStorage['sound.sel'] ?? 't0'; // t<i>: a track; tick-host, tick-phones; mix
const SIDE = { host: 'big speakers', phones: 'phones' };
const pick = () => (['mix', 'tick-host', 'tick-phones'].includes(sel) || kit.tracks[sel.slice(1)] ? sel : (sel = 'mix'));
const at = id => (id.startsWith('tick-') ? `data-t="${id.slice(5)}"` : `data-x="${id.slice(1)}"`);
const dB = g => (g > 0 ? Math.max(-60, Math.round(20 * Math.log10(g) * 2) / 2) : -60); // a gain in dB (−60: silent)
const NOTE = n => ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'][((n % 12) + 12) % 12] + (Math.floor(n / 12) - 1);
const BLACK = n => [1, 3, 6, 8, 10].includes(((n % 12) + 12) % 12);
const num = (a, f, v, step, title) => `<input class="num" type="number" step="${step}" ${a} data-f="${f}" value="${v}" title="${title}">`;
const seg = (a, f, opts, v) => opts.map(([o, l]) => `<button class="seg ${o === v ? 'on' : ''}" ${a} data-set="${f}" data-v="${o}">${l}</button>`).join('');
const tracks = k => kit.tracks.map((x, i) => [x, 't' + i]).filter(([x]) => x.thread === k);
// where a track sounds in each step: velocity (hits) or 1 where a note starts (notes)
const stepsOf = x => { if (x.kind !== 'notes') return x.steps; const on = new Set(x.notes.map(n => n[0])); return Array.from({ length: x.bars * 16 }, (_, i) => +on.has(i)); };
// a hits track's big sequence: rows of 16 (a bar a row), to click (at most 256 cells: elements are fine)
const bars = x => Array.from({ length: x.bars }, (_, b) => `<div class="bar"><span class="n">${b + 1}</span>${x.steps.slice(b * 16, b * 16 + 16).map((v, s) => `<i class="${v >= 0.75 ? 'on' : v > 0 ? 'soft' : ''}" data-i="${b * 16 + s}"></i>`).join('')}</div>`).join('');

// The little sequences and the piano roll are drawn on canvases: thousands of cells as page elements made every change
// and every step of the playhead slow. Each is drawn again only when what it shows changed (cv.sig).
const DPR = Math.min(2, devicePixelRatio || 1);
const colour = el => getComputedStyle(el).getPropertyValue('--c').trim() || '#777';
function sized(cv, w, h) {
  if (cv.width !== Math.round(w * DPR) || cv.height !== Math.round(h * DPR)) { cv.width = Math.round(w * DPR); cv.height = Math.round(h * DPR); cv.style.width = w + 'px'; cv.style.height = h + 'px'; }
  const g = cv.getContext('2d');
  g.setTransform(DPR, 0, 0, DPR, 0, 0);
  g.clearRect(0, 0, w, h);
  return g;
}
// a track's little sequence in the list: a row of 16 per bar; `now` the step playing (dark)
function drawMini(cv, x, now = -1) {
  const st = stepsOf(x), sig = st.join() + '|' + now;
  if (cv.sig === sig) return;
  cv.sig = sig;
  const g = sized(cv, 16 * 7, x.bars * 6), c = colour(cv);
  st.forEach((v, i) => {
    const X = (i % 16) * 7, Y = Math.floor(i / 16) * 6;
    g.globalAlpha = v > 0 && v < 0.75 && i !== now ? 0.45 : 1;
    g.fillStyle = v > 0 ? c : i === now ? '#222' : i % 4 === 0 ? '#d6d6d6' : '#e6e6e6';
    g.fillRect(X, Y, 6, 5);
    if (i === now && v > 0) { g.strokeStyle = '#222'; g.strokeRect(X + 0.5, Y + 0.5, 5, 4); }
  });
  if (now >= 0) { g.globalAlpha = 1; g.fillStyle = '#222'; g.fillRect(0, Math.floor(now / 16) * 6, 1, 5); } // the bar it's in
}
// a notes track's piano roll: a row per note (every note ChucK can be given, highest on top), a cell per 16th, the
// bars side by side; it scrolls both ways (opened at the track's `low`), names and bar numbers kept in view
const LOWEST = 24, RH = 12, CW = 14, BARW = 16 * CW + 8; // C1; a row, a step and a bar in px
const PS = Array.from({ length: ROLL_TOP - LOWEST + 1 }, (_, r) => ROLL_TOP - r);
const xOf = i => Math.floor(i / 16) * BARW + (i % 16) * CW;
const rollHtml = x => `<div class="rhead"><span class="n"></span>${Array.from({ length: x.bars }, (_, b) => `<span class="g">bar ${b + 1}</span>`).join('')}</div>
  <div class="rbody"><div class="keys">${PS.map(p => `<span class="${p % 12 === 0 ? 'c' : ''}">${NOTE(p)}</span>`).join('')}</div><div class="rwrap"><canvas class="roll"></canvas><div class="ph" hidden></div></div></div>`;
function drawRoll(cv, x) {
  const sig = JSON.stringify(x.notes) + x.bars;
  if (cv.sig === sig) return;
  cv.sig = sig;
  const n = x.bars * 16, g = sized(cv, x.bars * BARW, PS.length * RH), c = colour(cv);
  PS.forEach((p, r) => { // the empty grid: black keys darker, every beat marked, a line under each C
    const blk = BLACK(p);
    for (let i = 0; i < n; i++) { g.fillStyle = i % 4 === 0 ? (blk ? '#d9d9d9' : '#e4e4e4') : blk ? '#e6e6e6' : '#f2f2f2'; g.fillRect(xOf(i), r * RH, CW - 1, RH - 1); }
    if (p % 12 === 0) { g.fillStyle = '#c4c4c4'; for (let b = 0; b < x.bars; b++) g.fillRect(b * BARW, r * RH + RH - 1, 16 * CW - 1, 1); }
  });
  g.fillStyle = c;
  for (const [s, p, l] of x.notes) {
    const r = ROLL_TOP - p;
    for (let i = s; i < Math.min(n, s + l); i++) { g.globalAlpha = i === s ? 1 : 0.55; g.fillRect(xOf(i), r * RH, CW - 1, RH - 1); }
  }
  g.globalAlpha = 1;
}
// a point on the roll: its step and note (null between bars or off the grid)
function cellAt(cv, e) {
  const r = cv.getBoundingClientRect(), X = e.clientX - r.left, Y = e.clientY - r.top, b = Math.floor(X / BARW), s = Math.floor((X - b * BARW) / CW), row = Math.floor(Y / RH);
  return s < 16 && b >= 0 && row >= 0 && row < PS.length ? { i: b * 16 + s, p: PS[row] } : null;
}
const toLow = x => { const el = document.querySelector('[data-grid].notes'); if (el) el.scrollTop = (ROLL_TOP - (x.low + ROLL - 1)) * RH; };

function render() {
  const f = document.activeElement, keep = f?.dataset?.f && { sel: [...f.attributes].filter(a => a.name.startsWith('data-')).map(a => `[${a.name}="${a.value}"]`).join(''), a: f.selectionStart, b: f.selectionEnd };
  draw();
  const g = keep && document.querySelector(keep.sel);
  if (g) { g.focus(); try { g.setSelectionRange(keep.a, keep.b); } catch {} }
}
function draw() {
  pick();
  $('controls').innerHTML = `
    <label title="the tempo you listen at here (saved with the sound)">${num('data-k', 'bpm', kit.bpm, 1, 'beats a minute')} bpm</label>
    <label title="every track reaches its swing this many bars after each split or join (0: at once)">swing in over ${num('data-k', 'build', kit.build, 1, 'bars (0: at once)')} bars</label>
    <label title="the bar before a split is silent"><input type="checkbox" data-k data-f="drop" ${kit.drop ? 'checked' : ''}> silent before a split</label>
    <label title="the bar before a join: ${esc(doubler(kit)?.name ?? "thread A's first hits on the host")} in 8ths"><input type="checkbox" data-k data-f="double" ${kit.double ? 'checked' : ''}> ${esc(doubler(kit)?.name ?? 'A')} 8ths before a join</label>
    <label title="the script's last bar is silent"><input type="checkbox" data-k data-f="end" ${kit.end ? 'checked' : ''}> silent last bar</label>`;
  $('list').innerHTML = `<div class="thread" style="--c: #777"><span class="who blank"></span><div>
    <div class="row ${sel === 'mix' ? 'sel' : ''}" data-sel="mix"><span></span><span class="nm">mix</span><span class="note">levels in dB · the room</span></div>
    ${['host', 'phones'].map(k => `<div class="row ${sel === 'tick-' + k ? 'sel' : ''}" data-sel="tick-${k}"><span></span><span class="nm">tick<small>${k}</small></span><span class="note">beat one of each row</span><span class="state" data-t="${k}" data-s></span></div>`).join('')}</div></div>` + [0, 1, 2, 3].map(k => `<div class="thread t${k}">
    <button class="who ${muted.has(k) ? 'off' : ''}" data-h="${k}" title="hear thread ${NAMES[k]} (click to mute)">${NAMES[k]}</button>
    <div>${tracks(k).map(([x, id]) => `<div class="row ${id === sel ? 'sel' : ''} ${silent(id) ? 'muted' : ''}" data-sel="${id}"><span class="ms"><button class="m ${off.has(id) ? 'on' : ''}" data-m="${id}" title="mute: turn this track off while listening (only for you)">M</button><button class="s ${solo.has(id) ? 'on' : ''}" data-solo="${id}" title="solo: hear only this track (and any others soloed) while listening">S</button></span><span class="nm">${esc(x.name)}<small>${x.on === 'phones' ? 'phones' : 'host'}</small></span><canvas class="mini" ${at(id)} data-mini></canvas><span class="state" ${at(id)} data-s></span></div>`).join('')}
    <div class="add">add to ${NAMES[k]}: <button data-add="hits" data-th="${k}">+ hits</button> <button data-add="notes" data-th="${k}">+ notes</button></div></div></div>`).join('');
  soloed();
  if (sel === 'mix') return mixer();
  if (sel.startsWith('tick-')) { // a tick has no sequence: it's where the script puts it
    const k = sel.slice(5), a = at(sel);
    $('edit-one').innerHTML = `<div style="--c: #777"><h2>Tick · ${SIDE[k]} <span class="state" ${a} data-s></span></h2>
      <div class="fields"><label>level ${num(a, 'db', dB(kit.ticks[k].gain), 0.5, 'dB')} dB</label><button ${a} data-a="hit">▶ hear it once</button></div>
      <p class="note-big">It plays on beat one of the first bar of every row ${k === 'host' ? 'that shows something on the host, from the big speakers' : 'that shows something on the phones (words or a picture), from the phones of that thread'}.
      Nothing to sequence: the script's rows place it. While listening it flashes in the list as it plays.</p>
      <h3>Sound <span class="hint">ChucK: g is how hard (0–1); play into out. tick.wav (the recorded wood block) can be read with SndBuf. Rendered to a sample when you stop typing.</span></h3>
      <textarea class="code" ${a} data-f="code" spellcheck="false">${esc(kit.ticks[k].code)}</textarea></div>`;
    return refresh();
  }
  const x = kit.tracks[sel.slice(1)], a = at(sel), notes = x.kind === 'notes';
  $('edit-one').innerHTML = `<div class="t${x.thread}">
    <h2><span class="dot"></span><input class="name" ${a} data-f="name" value="${esc(x.name)}" title="the track's name"> <span class="kind">${notes ? 'notes' : 'hits'}</span> <span class="state" ${a} data-s></span>
      <button class="remove" ${a} data-a="remove" title="take this track away">remove</button></h2>
    <div class="fields">
      <span>thread ${seg(a, 'thread', [0, 1, 2, 3].map(k => [k, NAMES[k]]), x.thread)}</span>
      <span title="the host's speakers, or the phones on this thread (while their row shows something)">plays on ${seg(a, 'on', [['host', 'host'], ['phones', 'phones']], x.on)}</span>
      <span>bars ${seg(a, 'bars', BARS.map(n => [n, n]), x.bars)}</span>
    </div>
    <div class="fields">
      <label>level ${num(a, 'db', dB(x.gain), 0.5, 'dB (also in the mix)')} dB</label>
      <label>swing ${num(a, 'swing', x.swing, 0.01, 'its off 16ths late by this share of a 16th (0: straight)')} of a 16th</label>
      <button ${a} data-a="hit">▶ hear it once</button>
    </div>
    ${notes ? `<p class="hint scrollhint">↕ scroll for higher and lower notes (C1 to C8) · ↔ scroll along the ${x.bars} bar${x.bars > 1 ? 's' : ''} · drag the bar under it to make it bigger</p>` : ''}
    <div class="seq ${notes ? 'notes' : ''}" ${a} data-grid ${notes ? `style="height: ${rollH}px"` : ''}></div>
    ${notes ? '<div class="grip" title="drag to make the piano roll taller or shorter">⋯ drag to resize ⋯</div>' : ''}
    <p class="hint">${notes ? 'Click an empty cell to put a note there (you hear it); drag right to hold it longer. Click a note to take it away. Any notes, any chords.' : 'Click a step: on → soft → off.'} The sequence starts again at every split and join.</p>
    <h3>Sound <span class="hint">ChucK: ${notes ? 'fun void NAME(float g, float freq, UGen out): g how hard (0–1), freq the note in Hz; each note used is rendered once, and cut off at its length' : 'fun void NAME(float g, UGen out): g is how hard (0–1)'}; play into out. Effects go here. Rendered when you stop typing.</span></h3>
    <textarea class="code" ${a} data-f="code" spellcheck="false">${esc(x.code)}</textarea></div>`;
  refresh();
  if (notes && (sel !== shownSel)) toLow(x); // opened where its notes are (not moved when someone else's change redraws it)
  shownSel = sel;
}
let shownSel = null;
// The mix: every level in dB, a side at a time (the big speakers, the phones): the side's own level, its tick, its
// tracks; and how many phones the room has (only for listening here: the show has its own)
let phonesN = +localStorage['sound.phones'] || 25;
const fader = (label, a, f, v, c = '') => `<div class="fader ${c}"><span class="nm">${label}</span><input type="range" min="-60" max="${f === 'db' ? 6 : 12}" step="0.5" ${a} data-f="${f}" value="${v}"><span>${num(a, f, v, 0.5, 'dB')} dB</span></div>`;
function mixer() {
  const side = k => `<div class="side"><h3>${SIDE[k]}</h3>
    ${fader(`<b>all of the ${SIDE[k]}</b>`, 'data-mix', k, kit.mix[k], 'master')}
    ${fader('tick', `data-t="${k}"`, 'db', dB(kit.ticks[k].gain))}
    ${kit.tracks.map((x, i) => [x, i]).filter(([x]) => x.on === k).map(([x, i]) => fader(`<span class="dot t${x.thread}"></span>${esc(x.name)} <small>${NAMES[x.thread]}</small>`, `data-x="${i}"`, 'db', dB(x.gain), `t${x.thread}`)).join('') || '<p class="hint">no tracks here</p>'}</div>`;
  $('edit-one').innerHTML = `<h2>Mix</h2>
    <p class="note-big">Levels in dB, saved with the sound: the show plays them. Everything is on one of two sides: the
    two big speakers (the host) or the phones. While listening (Loop, Demo show) the room is simulated: the host's
    sounds from the big speakers, and each thread's sounds from its share of the phones, each phone a small speaker
    (no bass), together louder the more phones there are.</p>
    <div class="fields"><label>phones in the room <input class="num" type="number" min="1" max="500" id="nphones" value="${phonesN}"></label> <span class="hint">(only for listening here)</span></div>
    <div class="mixer">${side('host')}${side('phones')}</div>`;
  refresh();
}
// what follows from the kit, put in place (the field being typed in is left alone)
function refresh() {
  for (const el of document.querySelectorAll('[data-mini]')) { const x = target(el); if (x) drawMini(el, x, nowAt.get(x) ?? -1); }
  for (const el of document.querySelectorAll('[data-grid]')) {
    const x = target(el);
    if (!x) continue;
    if (x.kind === 'notes') { if (el.bars !== x.bars) { el.innerHTML = rollHtml(x); el.bars = x.bars; } drawRoll(el.querySelector('canvas'), x); }
    else { const html = bars(x); if (el.html !== html) { el.innerHTML = el.html = html; now = null; } }
  }
  document.querySelectorAll('#list .row[data-sel^="t"] .nm').forEach(n => { const x = kit.tracks[n.parentNode.dataset.sel.slice(1)]; if (x && n.firstChild.textContent !== x.name) n.firstChild.textContent = x.name; });
  for (const el of document.querySelectorAll('[data-set]')) el.classList.toggle('on', String(target(el)?.[el.dataset.set]) === el.dataset.v);
  for (const el of document.querySelectorAll('[data-f]')) {
    const x = target(el), f = el.dataset.f;
    if (!x || el === document.activeElement) continue;
    const v = f === 'db' ? dB(x.gain) : x[f];
    if (el.type === 'checkbox') el.checked = !!v;
    else if (el.value !== String(v)) el.value = v;
  }
  for (const el of document.querySelectorAll('textarea[data-f=code]')) { if (el === document.activeElement && el.value !== target(el).code) keepCaret(el, target(el).code); fit(el); }
  samples();
  if (preview) restart();
}
const fit = el => { el.style.height = 'auto'; el.style.height = el.scrollHeight + 2 + 'px'; }; // the whole code, never a scrollbar
const target = el => (el.dataset.t != null ? kit.ticks[el.dataset.t] : el.dataset.x != null ? kit.tracks[el.dataset.x] : el.dataset.mix != null ? kit.mix : el.dataset.k != null ? kit : null);
// someone else's typing in the code you're in: put in, your caret moved along with it
function keepCaret(el, v) {
  const old = el.value, [a, b] = [el.selectionStart, el.selectionEnd];
  let p = 0;
  while (p < old.length && p < v.length && old[p] === v[p]) p++;
  const move = i => (i > p ? Math.max(p, i + v.length - old.length) : i);
  el.value = v;
  el.setSelectionRange(move(a), move(b));
}

document.addEventListener('input', e => {
  const el = e.target, x = target(el), f = el.dataset.f;
  if (el.id === 'nphones' && +el.value > 0) { localStorage['sound.phones'] = phonesN = +el.value; if (preview) restart(); return; }
  if (!x || !f) return;
  if (f === 'db') { if (el.value === '' || !Number.isFinite(+el.value)) return; x.gain = +el.value <= -60 ? 0 : 10 ** (+el.value / 20); return changed(); } // (its twin, slider or number, follows)
  if (el.type === 'checkbox') x[f] = el.checked;
  else if (f === 'code') { x.code = el.value; fit(el); }
  else if (f === 'name') { x.name = el.value; const n = document.querySelector(`.row[data-sel="${sel}"] .nm`); if (n) n.firstChild.textContent = el.value; }
  else if (el.value !== '' && Number.isFinite(+el.value)) x[f] = +el.value;
  else return;
  changed();
});
document.addEventListener('click', e => {
  const el = e.target.closest('[data-m], [data-solo], [data-clear-solo], [data-sel], [data-h], [data-a], [data-set], [data-add], [data-grid]:not(.notes) i[data-i]'); // (a little sequence's steps: just its track's row, picked)
  if (!el) return;
  if (el.dataset.m || el.dataset.solo || el.dataset.clearSolo != null) { // mute and solo, while listening (yours only: the show plays them all)
    const set = el.dataset.m ? off : solo, id = el.dataset.m || el.dataset.solo;
    if (el.dataset.clearSolo != null) solo.clear(); else if (set.has(id)) set.delete(id); else set.add(id);
    soloed();
    if (preview) restart();
    return;
  }
  if (el.dataset.sel) { localStorage['sound.sel'] = sel = el.dataset.sel; return render(); }
  if (el.dataset.h != null) { const k = +el.dataset.h; if (muted.has(k)) muted.delete(k); else muted.add(k); el.classList.toggle('off', muted.has(k)); now = null; return; }
  if (el.dataset.add) { // a new track: its function named for it, so its code is ready to change
    const n = kit.tracks.filter(x => x.kind === el.dataset.add).length + 1, name = `${el.dataset.add === 'notes' ? 'synth' : 'perc'}${n}`;
    kit.tracks.push({ ...NEW[el.dataset.add](name), thread: +el.dataset.th, on: el.dataset.add === 'notes' ? 'phones' : 'host' });
    localStorage['sound.sel'] = sel = 't' + (kit.tracks.length - 1);
    return changed(true);
  }
  const x = target(el);
  if (el.dataset.a === 'hit') return hit(x);
  if (el.dataset.a === 'remove') { if (!confirm(`Take “${x.name}” away? (Its sequence and code go with it.)`)) return; kit.tracks.splice(+el.dataset.x, 1); sel = 't0'; return changed(true); }
  if (el.dataset.set) { x[el.dataset.set] = isNaN(+el.dataset.v) ? el.dataset.v : +el.dataset.v; if (el.dataset.set === 'thread') return changed(true); }
  else { const tr = target(el.closest('[data-x]')), i = +el.dataset.i; tr.steps[i] = tr.steps[i] >= 0.75 ? 0.5 : tr.steps[i] > 0 ? 0 : 1; } // on, soft, off
  changed(el.dataset.set === 'on');
});
// the piano roll: press on an empty cell for a note (heard), drag right to hold it; press on a note to take it away
// the piano roll's height: dragged by the bar under it, kept for next time
let rollH = +localStorage['sound.rollH'] || 334, sizing = null;
document.addEventListener('pointerdown', e => {
  if (!e.target.closest('.grip')) return;
  e.preventDefault();
  const g = document.querySelector('[data-grid].notes');
  sizing = { g, y: e.clientY, h: g.offsetHeight };
});
document.addEventListener('pointermove', e => { if (sizing) sizing.g.style.height = (rollH = Math.max(120, Math.min(1100, sizing.h + e.clientY - sizing.y))) + 'px'; });
document.addEventListener('pointerup', () => { if (sizing) { sizing = null; localStorage['sound.rollH'] = rollH; } });
let drawing = null; // { ix (the track), s, p }: the note being drawn (found again: changed() makes the kit anew)
document.addEventListener('pointerdown', e => {
  const cv = e.target.closest?.('canvas.roll'), at = cv && cellAt(cv, e);
  if (!at) return;
  e.preventDefault();
  const ix = +cv.closest('[data-x]').dataset.x, x = kit.tracks[ix], { i, p } = at;
  const hitNote = x.notes.findIndex(([s, q, l]) => q === p && s <= i && i < s + l);
  if (hitNote >= 0) { x.notes.splice(hitNote, 1); return changed(); }
  x.notes.push([i, p, 1]);
  drawing = { ix, s: i, p, cv };
  play(sampleOf(x.code, p), x.gain, 0.4);
  changed();
});
document.addEventListener('pointermove', e => {
  if (!drawing) return;
  const at = cellAt(drawing.cv, e), x = kit.tracks[drawing.ix], note = x?.notes.find(n => n[0] === drawing.s && n[1] === drawing.p);
  if (!at || !note || at.i < note[0]) return;
  const l = at.i - note[0] + 1;
  if (l !== note[2]) { note[2] = l; drawRoll(drawing.cv, x); }
});
document.addEventListener('pointerup', () => { if (drawing) { drawing = null; changed(); } });

// While listening, what it's doing: the bar, the threads on, what the bar does (silent before a split, the hits in
// 8ths before a join); every track's step now (in its little sequence, and the big one being edited); a track lights
// up as it sounds, and dims while its thread is off.
let now = null, nowCell = null, lastTick = null;
const nowAt = new Map(); // track → the step it's on now (in its sequence), while listening
const flash = el => el?.animate([{ color: colour(el), textShadow: `0 0 1px ${colour(el)}` }, {}], { duration: 250, easing: 'ease-out' }); // (no layout forced)
function playhead(bars, t) {
  const b = bars.findLast(b => b.t <= t), step = b ? Math.min(15, Math.floor(((t - b.t) / b.dur) * 16)) : null, here = b ? bars.indexOf(b) * 16 + step : null;
  if (here === now) return;
  now = here;
  const dbl = doubler(preview.kit);
  const tk = b && step === 0 ? [...preview.ticks].find(([t]) => Math.abs(t - b.t) < 1e-3)?.[1] : null; // a row starts here: which tick
  if (tk) { flash(document.querySelector(`.row[data-sel="tick-${tk}"] .nm`)); lastTick = tk; }
  document.querySelectorAll('#list .who[data-h]').forEach((w, k) => w.classList.toggle('idle', !!b && (!b.ids.includes(k) || b.drop)));
  const rows = document.querySelectorAll('#list .row[data-sel^="t"]:not([data-sel^="tick"])');
  rows.forEach(row => {
    const id = row.dataset.sel, x = kit.tracks[id.slice(1)];
    if (!x) return;
    const on = !!b && b.ids.includes(x.thread) && !b.drop, i = on ? (b.n % x.bars) * 16 + step : -1;
    row.classList.toggle('idle', !!b && (!on || muted.has(x.thread) || silent(id))); // off now, or muted: dimmed
    nowAt.set(x, i);
    drawMini(row.querySelector('canvas'), x, i);
    const v = !on ? 0 : b.double && x === dbl ? +(step % 2 === 0) : stepsOf(x)[i];
    if (v > 0 && !muted.has(x.thread) && !silent(id)) flash(row.querySelector('.nm'));
  });
  // the track being edited: its step marked in the big sequence, or a column on the roll
  const x = kit.tracks[sel.slice(1)], i = x ? nowAt.get(x) ?? -1 : -1, grid = document.querySelector('[data-grid]');
  nowCell?.classList.remove('now');
  nowCell = null;
  if (grid?.classList.contains('notes')) { const ph = grid.querySelector('.ph'); if (ph) { ph.hidden = i < 0; ph.style.left = xOf(Math.max(0, i)) + 'px'; } }
  else if (grid && i >= 0) { nowCell = grid.querySelector(`i[data-i="${i}"]`); nowCell?.classList.add('now'); }
  $('now').innerHTML = !b ? '' : `bar ${bars.indexOf(b) + 1}/${bars.length} ${b.ids.map(k => `<span class="pill t${k} ${muted.has(k) ? 'off' : ''}">${NAMES[k]}</span>`).join('')} `
    + (lastTick ? `<span class="tk">tick: ${SIDE[lastTick]}</span> ` : '')
    + (b.drop ? '<b>silent before a split</b>' : b.double ? `<b>${esc(dbl?.name)} 8ths before a join</b>` : preview.mode === 'demo' ? `swing ${Math.round(b.swing * 100)}% in` : '');
}
const stopped = () => {
  now = null; lastTick = null; nowAt.clear(); $('now').innerHTML = '';
  nowCell?.classList.remove('now'); nowCell = null;
  document.querySelectorAll('.ph').forEach(p => (p.hidden = true));
  for (const r of document.querySelectorAll('.row.idle, .who.idle')) r.classList.remove('idle');
  refresh();
};

// ---- samples: each sound's code rendered by ChucK, kept by the server under its hash ----
const got = new Map(); // a sample's file → { state: 'checking' | 'rendering' | 'ready' | 'error', buffer?, msg? }
const wanted = () => [[kit.ticks.host.code, null], [kit.ticks.phones.code, null], ...kit.tracks.flatMap(x => (x.kind === 'notes' ? [...new Set(x.notes.map(n => n[1]))].map(p => [x.code, p]) : [[x.code, null]]))];
let soon, busy = false;
function samples() { clearTimeout(soon); soon = setTimeout(fetchAll, 700); show(); } // once typing pauses
async function fetchAll() {
  if (busy) return samples(); // one pass at a time: again once this one's done
  busy = true;
  for (const [code, midi] of wanted()) {
    const src = sampleOf(code, midi);
    if (got.has(src)) continue;
    got.set(src, { state: 'checking' });
    show();
    try {
      const r = await fetch(src, { cache: 'no-cache' });
      if (r.ok) got.set(src, { state: 'ready', buffer: await audio().decodeAudioData(await r.arrayBuffer()) });
      else {
        got.set(src, { state: 'rendering' });
        show();
        const { wav, buffer, msg } = await renderSound(code, midi);
        if (key) { const u = await fetch(`/api/sample?key=${encodeURIComponent(key)}&hash=${src.slice(10, -4)}`, { method: 'POST', body: wav }); if (!u.ok) throw new Error('not kept: ' + (await u.json()).error); }
        got.set(src, { state: 'ready', buffer, msg });
      }
    } catch (e) { got.set(src, { state: 'error', msg: e.message ?? String(e) }); }
    show();
    if (preview) restart();
  }
  busy = false;
}
// a track's state: its samples' (a notes track: all of its notes')
function stateOf(x) {
  const ss = (x.kind === 'notes' ? samplesOf(x) : [sampleOf(x.code)]).map(s => got.get(s) ?? { state: 'checking' });
  if (!ss.length) return { state: 'ready', text: 'no notes yet: click the roll to add some' };
  const bad = ss.find(s => s.state === 'error'), wait = ss.find(s => s.state !== 'ready');
  if (bad) return bad;
  if (wait) return { state: wait.state, text: x.kind === 'notes' ? `${wait.state}… ${ss.filter(s => s.state === 'ready').length}/${ss.length} notes` : wait.state + '…' };
  return { state: 'ready', text: x.kind === 'notes' ? `rendered · ${ss.length} note${ss.length > 1 ? 's' : ''}` : `rendered · ${ss[0].buffer.duration.toFixed(2)} s`, msg: ss.find(s => s.msg)?.msg };
}
// Loop and Demo show wait until every sound is rendered (nothing to hear yet otherwise); the buttons say why
function lock() {
  const all = wanted().map(([c, m]) => got.get(sampleOf(c, m))?.state ?? 'checking'), ready = all.filter(s => s === 'ready').length;
  const bad = kit.tracks.filter(x => stateOf(x).state === 'error').map(x => `${x.name} (${NAMES[x.thread]})`).concat(['host', 'phones'].filter(k => stateOf(kit.ticks[k]).state === 'error').map(k => `tick (${k})`));
  const why = bad.length ? `fix the ChucK of ${bad.join(', ')} to listen` : ready < all.length ? `rendering sounds… ${ready} of ${all.length}` : '';
  for (const m of Object.keys(LISTEN)) {
    const b = $(m);
    b.disabled = !!why && preview?.mode !== m; // (one playing can always be stopped)
    b.title = why || LISTEN[m].what;
  }
  if ($('wav').textContent !== 'rendering…') { $('wav').disabled = !!why; $('wav').title = why || '16 bars of the loop, as Loop plays it (mix, room, mutes and solos), to loop seamlessly'; }
  $('waiting').textContent = why && !preview ? why : '';
  $('waiting').className = bad.length ? 'err' : '';
}
function show() {
  lock();
  for (const el of document.querySelectorAll('[data-s]')) {
    const x = target(el);
    if (!x) continue;
    const s = stateOf(x), short = el.closest('.row'); // in the list: just how it is; in the editor: all of it
    el.className = 'state' + (s.state === 'error' ? ' bad' : '');
    el.textContent = s.state === 'error' ? (short ? 'error' : s.msg) : s.state === 'ready' ? (short ? '✓' : s.text + (s.msg ? ' · ' + s.msg : '')) : short ? '…' : s.text;
  }
}

// A sound's code played once, offline, into a sample: its function called with g = 1 (and a note's frequency) into
// the output for 4 s, then cut where it starts and ends (silence trimmed). ChucK's own messages come back as the error.
const SR = 44100, LONGEST = 4;
async function renderSound(code, midi) {
  const fn = nameOf(code);
  if (!fn) throw new Error(`the code needs a function: fun void NAME(float g, ${midi == null ? '' : 'float freq, '}UGen out) { … }`);
  const { Chuck } = await import('./vendor/webchuck/chuck.js');
  const ctx = new OfflineAudioContext(2, SR * LONGEST, SR), said = [];
  const ck = await Chuck.init([{ serverFilename: new URL(TICK_FILE, location.href).href, virtualFilename: 'tick.wav' }], ctx, 2, new URL('vendor/webchuck/', location.href).href); // tick.wav: for SndBuf
  ck.chuckPrint = m => said.push(m);
  ck.connect(ctx.destination);
  ck.runCode(`${code}\nGain __out => dac;\nspork ~ ${fn}(1.0, ${midi == null ? '' : `Std.mtof(${midi}), `}__out);\n${LONGEST}::second => now;\n`).catch(e => said.push(String(e)));
  const x = (await ctx.startRendering()).getChannelData(0);
  let a = 0, b = x.length;
  while (a < b && x[a] === 0) a++; // ChucK starts a few samples in: the sound starts on its hit
  while (b > a && Math.abs(x[b - 1]) < 1e-4) b--;
  if (b <= a) throw new Error(said.join(' ').trim() || 'silent: nothing reached out');
  const y = x.slice(a, Math.min(x.length, b + SR * 0.005)), buffer = audio().createBuffer(1, y.length, SR);
  buffer.copyToChannel(y, 0);
  return { wav: wavOf(y), buffer, msg: said.find(m => /error/i.test(m)) };
}
// 16-bit mono WAV
function wavOf(y) {
  const v = new DataView(new ArrayBuffer(44 + y.length * 2)), str = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  str(0, 'RIFF'); v.setUint32(4, 36 + y.length * 2, true); str(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, SR, true); v.setUint32(28, SR * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); str(36, 'data'); v.setUint32(40, y.length * 2, true);
  y.forEach((s, i) => v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, s)) * 32767, true));
  return v.buffer;
}

// ---- hearing it ----
async function play(src, gain, len) { // one sample now (a new note: once it's rendered)
  unlock();
  for (let i = 0; i < 40 && got.get(src)?.state !== 'ready' && got.get(src)?.state !== 'error'; i++) { samples(); await new Promise(r => setTimeout(r, 100)); }
  const b = got.get(src)?.buffer;
  if (!b) return;
  const c = audio(), n = Object.assign(c.createBufferSource(), { buffer: b }), g = c.createGain();
  g.gain.value = gain;
  if (len) { g.gain.setValueAtTime(gain, c.currentTime + len - 0.05); g.gain.linearRampToValueAtTime(0, c.currentTime + len); }
  n.connect(g).connect(c.destination);
  n.start();
}
const hit = x => (!x.kind ? play(sampleOf(x.code), x.gain) : x.kind === 'notes' ? play(sampleOf(x.code, x.notes[0]?.[1] ?? 60), x.gain) : play(sampleOf(x.code), x.gain)); // a notes track: its first note
// What you listen to over: a made-up script, 8 bars a row, words on every phone so the phones' tracks play.
//   loop: all four threads on, nothing changing (no drops, no 8ths, swung fully), round and round
//   demo: a show might go like this: A → AB → ABCD → AB → A, with its splits and joins
const LISTEN = {
  loop: { label: 'Loop', what: 'every track on every thread, round and round (16 bars). How the sequences sound together; no splits or joins.' },
  demo: { label: 'Demo show', what: 'a made-up script (A → AB → ABCD → AB → A, 8 bars each) to give an idea of a show. A real script’s rows decide when each thread plays.' },
};
function made(bpm, loop) {
  const dur = (8 * 240) / bpm, cell = () => ({ big: { kind: 'text', text: 'la' }, small: { kind: 'text', text: Array(32).fill('la').join(' ') } });
  const threads = loop ? [{}, { parent: 0, spans: [[0, null]] }, { parent: 0, spans: [[0, null]] }, { parent: 1, spans: [[0, null]] }]
    : [{}, { parent: 0, spans: [[1, 4]] }, { parent: 0, spans: [[2, 3]] }, { parent: 1, spans: [[2, 3]] }];
  return compile(toPiece({ bpm, threads, rows: Array.from({ length: loop ? 2 : 5 }, () => ({ dur, cells: [cell(), cell(), cell(), cell()] })) }).beats);
}
const muted = new Set(), off = new Set(), solo = new Set(); // threads, tracks (t<i>) muted, tracks soloed while listening
// a track not heard while listening: muted, or something else is soloed (soloing beats muting, as on a desk)
const silent = id => (solo.size ? !solo.has(id) : off.has(id));
function soloed() { // the buttons, the rows and the header's solo line put right
  document.querySelectorAll('#list .row[data-sel^="t"]:not([data-sel^="tick"])').forEach(r => {
    const id = r.dataset.sel;
    r.classList.toggle('muted', silent(id));
    r.querySelector('.m')?.classList.toggle('on', off.has(id));
    r.querySelector('.s')?.classList.toggle('on', solo.has(id));
  });
  $('solo').innerHTML = solo.size ? `<b>solo:</b> ${[...solo].map(id => esc(kit.tracks[id.slice(1)]?.name)).join(', ')} <button data-clear-solo title="hear everything again">clear solo</button>` : '';
}
let preview = null; // { mode, kit, t0, length, bars, ticks, play }
// what a mode plays: { k (the kit as heard: mutes, solos; the loop with nothing changing), length, bars, evs }
function score(mode) {
  const loop = mode === 'loop', on = { ...kit, tracks: kit.tracks.filter((x, i) => !silent('t' + i)), ticks: solo.size ? { host: { ...kit.ticks.host, gain: 0 }, phones: { ...kit.ticks.phones, gain: 0 } } : kit.ticks }, k = loop ? { ...on, build: 0, drop: false, double: false, end: false } : on; // (soloing: the ticks too are quiet)
  const { cues, length } = made(kit.bpm, loop), bars = grid(cues, length, kit.bpm, k);
  // the room: each phone a small speaker, about 24 dB under the big speakers; a thread's share of the phones together
  // (not in step: their powers add, √n); on their own layer, through a high-pass (no bass from a phone)
  const phone = e => ({ ...e, gain: e.gain * Math.sqrt(Math.max(1, phonesN / e.ids.length)) * 10 ** (-24 / 20), bus: 'phones' });
  const evs = [...events(cues, 'big', length, 0, bars, k), ...events(cues, 'small', length, 0, bars, k).map(phone)].sort((a, b) => a.t - b.t);
  return { k, length, bars, evs };
}
const heard = e => !muted.has(e.lane != null ? e.ids[e.lane] : e.bus ?? -1); // (a thread muted)
function restart() {
  const { k, length, bars, evs } = score(preview.mode);
  room();
  preview.play?.(null, {}); // what the last one was sounding stops
  Object.assign(preview, { kit: k, length, bars, ticks: new Map(evs.filter(e => e.src === sampleOf(kit.ticks.host.code) && e.lane == null || e.src === sampleOf(kit.ticks.phones.code) && e.lane != null).map(e => [e.t, e.lane == null ? 'host' : 'phones'])), play: player(evs) });
}
let roomed = false;
function room() { // once: the phones' layer through a high-pass, as small speakers sound
  if (roomed) return;
  roomed = true;
  const b = bus('phones'), hp = audio().createBiquadFilter();
  Object.assign(hp, { type: 'highpass' }).frequency.value = 400;
  b.disconnect();
  b.connect(hp).connect(output());
}
function listen(mode) {
  unlock();
  const was = preview?.mode;
  if (preview) { preview.play(null, {}); preview = null; stopped(); }
  for (const m of Object.keys(LISTEN)) $(m).textContent = '▶ ' + LISTEN[m].label;
  $('listening').hidden = true;
  lock();
  if (was === mode) return; // the same button again: stop
  preview = { mode, t0: audio().currentTime + 0.1 };
  restart();
  $(mode).textContent = '■ stop';
  $('listening').hidden = false;
  lock();
  $('listening').innerHTML = `<b>Listening: ${LISTEN[mode].label.toLowerCase()}</b> · ${esc(LISTEN[mode].what)}`;
  (function frame() {
    if (!preview || preview.mode !== mode) return;
    requestAnimationFrame(frame);
    const t = (audio().currentTime - preview.t0) % preview.length, buffers = {};
    for (const [src, s] of got) if (s.buffer) buffers[src] = s.buffer;
    preview.play(t, buffers, heard);
    playhead(preview.bars, t);
  })();
}
// ---- downloads: the sound's data, and 16 bars of the loop as a WAV ----
const download = (blob, name) => { const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: name }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); };
$('json').onclick = () => download(new Blob([JSON.stringify(kit, null, 1)], { type: 'application/json' }), 'sound.json');
// The loop rendered offline as Loop plays it (the same events, mix, room, limiter, mutes and solos): exactly 16 bars,
// what still rings at the end added back onto the start, so the file loops without a seam.
$('wav').onclick = async () => {
  const b = $('wav'), was = b.textContent;
  b.disabled = true; b.textContent = 'rendering…';
  try {
    const { length, evs } = score('loop'), TAIL = 4, N = Math.round(length * SR), ctx = new OfflineAudioContext(1, N + TAIL * SR, SR);
    const lim = Object.assign(ctx.createDynamicsCompressor(), {});
    Object.entries({ threshold: -6, knee: 0, ratio: 20, attack: 0.002, release: 0.1 }).forEach(([k, v]) => (lim[k].value = v)); // sound.js's limiter
    lim.connect(ctx.destination);
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass'; hp.frequency.value = 400; hp.connect(lim);
    const buses = {}, busOf = k => (k == null ? lim : (buses[k] ??= (() => { const g = ctx.createGain(); g.connect(k === 'phones' ? hp : lim); return g; })()));
    for (const e of evs) {
      const buf = got.get(e.src)?.buffer;
      if (!buf || e.t >= length || !heard(e)) continue;
      const n = new AudioBufferSourceNode(ctx, { buffer: buf }), g = ctx.createGain();
      g.gain.value = e.gain;
      if (e.len != null) { g.gain.setValueAtTime(e.gain, e.t + Math.max(0, e.len - 0.05)); g.gain.linearRampToValueAtTime(0, e.t + e.len); }
      n.connect(g).connect(busOf(e.bus));
      if (e.duck) e.duck.forEach((d, k) => { if (k && d > 0) { const p = busOf(k).gain; p.cancelScheduledValues(e.t); p.setValueAtTime(1 - d, e.t); p.setTargetAtTime(1, e.t, 0.12); } });
      n.start(e.t);
      if (e.len != null) n.stop(e.t + e.len + 0.01);
    }
    const y = (await ctx.startRendering()).getChannelData(0), out = y.slice(0, N);
    for (let i = 0; i < TAIL * SR; i++) out[i % N] += y[N + i]; // the tail, round onto the start
    download(new Blob([wavOf(out)], { type: 'audio/wav' }), `sound-16-bars-${kit.bpm}bpm.wav`);
  } catch (e) { alert('Could not make the WAV: ' + e.message); }
  b.textContent = was;
  lock();
};
$('loop').onclick = () => listen('loop');
$('demo').onclick = () => listen('demo');
render(); // (again once the live sound arrives)
