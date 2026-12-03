// Plays reactive.js's sound events on the Web Audio clock. Each frame, events due within AHEAD seconds are
// scheduled at their exact time; a long sound (an open hat or ride's tail) that a screen joins part way through
// starts from where it would be; a short one that is already late is skipped, rather than heard off the beat.
// Listeners need a tap before they may make sound (unlock, on join).
// Every sound is a sample (the tick, and kit.js's sounds rendered from ChucK at /sound).
let ctx, out, panner, tried = 0;
const buses = [];
export const audio = () => {
  if (!ctx) {
    ctx = new AudioContext();
    out = ctx.createGain(); // every sound goes through it: /debug turns a frame down to hear another
    panner = ctx.createStereoPanner(); // /debug: host right, listeners left (pan)
    // a limiter: stacked hits stay off the ceiling
    const lim = ctx.createDynamicsCompressor();
    lim.threshold.value = -6; lim.knee.value = 0; lim.ratio.value = 20; lim.attack.value = 0.002; lim.release.value = 0.1;
    out.connect(lim).connect(panner).connect(ctx.destination);
  }
  return ctx;
};
// a thread's layer (the host's drums), which thread A's hits duck
export const bus = k => (buses[k] ??= (() => { const g = audio().createGain(); g.connect(out); return g; })());
export const unlock = () => audio().resume().catch(() => {}); // call inside a tap or click
export const output = () => (audio(), out); // where the host's ChucK plays into
export const hear = on => { audio(); out.gain.value = on ? 1 : 0; };
export const pan = x => { audio(); panner.pan.value = x; }; // -1 left … 1 right

const AHEAD = 0.25, LATE = 0.05, LONG = 1; // seconds: schedule ahead; a short sound this late is dropped; long = over 1 s

// A player for one screen's events (sorted by t). tick(t, buffers, mine) every frame with the show time (null when
// stopped); mine(e) says whether this screen plays an event (a listener: only its own thread's).
export function player(events) {
  let next = 0, lastT = null;
  const live = new Set(); // sounds started and not yet over, to stop if the show stops or jumps
  const stop = () => { for (const n of live) try { n.stop(); } catch {} live.clear(); }; // (a note may have stopped already)
  return function tick(t, buffers, mine = () => true) {
    const c = audio();
    if (c.state !== 'running' && performance.now() - tried > 1000) { tried = performance.now(); c.resume().catch(() => {}); }
    if (t == null || (lastT != null && (t < lastT - 0.5 || t > lastT + 2))) { // stopped, or jumped (a new start, "from")
      stop();
      next = t == null ? 0 : events.findIndex(e => e.t >= t - 15); // a long sound may still be sounding
      if (next < 0) next = events.length;
    }
    lastT = t;
    if (t == null || c.state !== 'running') return;
    while (next < events.length && events[next].t < t + AHEAD) {
      const e = events[next++], b = buffers[e.src];
      if (!b || !mine(e)) continue;
      const late = t - e.t, rate = e.rate ?? 1, dur = Math.min(b.duration / rate, e.len ?? Infinity); // a transposed sound plays faster or slower
      if (late > (dur > LONG ? dur : LATE)) continue;
      const n = Object.assign(c.createBufferSource(), { buffer: b }), g = c.createGain(), at = c.currentTime + Math.max(0, -late);
      n.playbackRate.value = rate;
      g.gain.value = e.gain;
      if (e.len != null) { g.gain.setValueAtTime(e.gain, at + Math.max(0, e.len - late - 0.05)); g.gain.linearRampToValueAtTime(0, at + Math.max(0, e.len - late)); } // cut short: a quick fade
      n.connect(g).connect(e.bus != null ? bus(e.bus) : out);
      // the sidechain: the other threads' layers dip under the hit and come back over about a beat
      if (e.duck) e.duck.forEach((d, k) => { if (k && d > 0) { const p = bus(k).gain; p.cancelScheduledValues(at); p.setValueAtTime(1 - d, at); p.setTargetAtTime(1, at, 0.12); } });
      n.start(at, Math.max(0, late) * rate);
      if (e.len != null) n.stop(at + Math.max(0, e.len - late) + 0.01); // (after start: a source can't be stopped before)
      live.add(n);
      n.onended = () => live.delete(n);
    }
  };
}
