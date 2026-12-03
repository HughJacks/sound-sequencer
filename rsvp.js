// RSVP (rapid serial visual presentation): one word at a time in one place, so the eye never has to move.
// Our version: the coloured letter is the one in the word's middle (middle() by the font's real widths; orp() by
// count, the left one of two in an even word; never quotes or punctuation), and it sits at the screen's centre, so
// the eye has one fixed point and words are centred to within half a letter. The usual speed readers (Spritz and the
// like) pin a letter left of the middle instead. Every word gets the same time for now (no holds at pauses or long
// words). Pure: the same text gives the same timing everywhere.

// The middle letter's index in the word (the name is the speed readers' "optimal recognition point").
export function orp(word) {
  const lead = word.match(/^\W*/)[0].length; // skip opening quotes and brackets
  const n = word.slice(lead).replace(/\W+$/, '').length;
  return lead + Math.max(0, Math.floor((n - 1) / 2));
}

// The same, by the font's real widths (width(text) → its advance), for a proportional font where the middle letter
// isn't in the middle: the letter whose centre is nearest the word's midpoint, skipping quotes and punctuation.
export function middle(word, width) {
  const mid = width(word) / 2;
  let best = orp(word), dist = Infinity;
  for (let k = 0; k < word.length; k++) {
    if (!/[\p{L}\p{N}]/u.test(word[k])) continue;
    const d = Math.abs((width(word.slice(0, k)) + width(word.slice(0, k + 1))) / 2 - mid);
    if (d < dist) [best, dist] = [k, d];
  }
  return best;
}

// How many word-times a word is held: sentence ends 2.5, clause breaks 1.5, long words 1.3 more. Off for now: every
// word gets the same time (HOLDS = true turns it back on).
const HOLDS = false;
const hold = w => !HOLDS ? 1 : (/[.!?…]["'”’)\]]*$/.test(w) ? 2.5 : /[,;:—–]["'”’)\]]*$/.test(w) ? 1.5 : 1) * (w.length > 8 ? 1.3 : 1);

// A | in the text ends a flash there, just that once (it isn't shown or counted as a word).
export const BREAK = '|';
export const tokens = text => (text ?? '').replaceAll(BREAK, ` ${BREAK} `).split(/\s+/).filter(Boolean);

// Words shown together on one flash: groups of `n` words, or (by 'chars') as many words as fit in n characters,
// punctuation and spaces counted (at least one word). A flash lasts as long as its words would one by one, so the pace
// (wpm) stays the same. tokens: words and BREAKs.
export function chunks(tokens, n = 1, by = 'words') {
  const out = [];
  let open = false;
  for (const w of tokens) {
    if (w === BREAK) { open = false; continue; }
    const last = out.at(-1), fits = open && (by === 'chars' ? [...last, w].join(' ').length <= n : last.length < n);
    if (fits) last.push(w); else out.push([w]);
    open = true;
  }
  return out;
}

// The flashes with their start and length in seconds (n: words in it); the pace moves evenly from `from` to `to` wpm
// across the text. chunk: { n, by } (chunks()), default one word at a time.
export function schedule(text, from, to = from, chunk = {}) {
  if (!(from > 0 && to > 0)) throw new Error('rsvp needs from and to wpm > 0');
  const all = tokens(text), words = all.filter(w => w !== BREAK);
  let t = 0, i = 0;
  return chunks(all, chunk.n || 1, chunk.by).map(group => {
    let dur = 0;
    for (const word of group) dur += (60 / (from + (to - from) * (words.length > 1 ? i++ / (words.length - 1) : 0))) * hold(word);
    const word = group.join(' '), w = { word, t, dur, n: group.length, orp: orp(word) };
    t += dur;
    return w;
  });
}

export const length = words => (words.length ? words.at(-1).t + words.at(-1).dur : 0);
// the flash at t; past the last one, the last one held (a row rounded up to whole measures ends on its last word)
export const wordAt = (words, t) => words.find(w => w.t <= t && t < w.t + w.dur) ?? (t >= length(words) && words.length ? words.at(-1) : null);
