// Standalone (GitHub Pages, no server): stands in for the app's share.js. The sound is kept in this browser
// (localStorage; other tabs follow), and exported or imported as a JSON file; the samples ChucK renders are kept in
// the browser's cache (Cache API) instead of on a server. Adds Export, Import and Reset to the page's header.
if (!location.hash) history.replaceState(null, '', location.pathname + location.search + '#local'); // the editor saves only with a "key"
const STORE = 'sound-sequencer', CACHE = 'sound-sequencer-samples';
const here = u => new URL(u, location.href).href, box = () => (self.caches ? caches.open(CACHE) : null);
const real = fetch.bind(window);
// the editor's two server calls, answered here: a rendered sample kept, a sample looked up
window.fetch = async (url, opt = {}) => {
  const u = String(url), up = /\/api\/sample\?.*hash=([0-9a-z]+)/.exec(u);
  if (up) { await (await box())?.put(here(`sounds/r/${up[1]}.wav`), new Response(opt.body, { headers: { 'content-type': 'audio/wav' } })); return new Response('{}'); }
  if (/sounds\/r\/[0-9a-z]+\.wav$/.test(u)) return (await (await box())?.match(here(u))) ?? new Response('', { status: 404 });
  return real(url, opt);
};

export function share({ onDoc, onStatus }) {
  const read = () => { try { return JSON.parse(localStorage[STORE] ?? 'null'); } catch { return null; } };
  const put = d => { localStorage[STORE] = JSON.stringify(d); onStatus('saved in this browser', true); };
  setTimeout(() => { const d = read(); onDoc(d ?? {}); onStatus(d ? 'saved in this browser' : 'the default sound (your changes save in this browser)', true); });
  addEventListener('storage', e => { if (e.key === STORE) onDoc(read() ?? {}); }); // another tab's change

  const bar = document.createElement('span');
  bar.innerHTML = '<button id="export" title="download this sound as a .json file">Export</button> <label class="import"><button type="button" title="load a sound from a .json file">Import</button><input type="file" accept=".json,application/json" hidden></label> <button id="reset" title="back to the default sound">Reset</button>';
  document.querySelector('header').append(bar);
  bar.querySelector('#export').onclick = () => {
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([JSON.stringify(read() ?? {}, null, 1)], { type: 'application/json' })), download: 'sound.json' });
    a.click();
    URL.revokeObjectURL(a.href);
  };
  const file = bar.querySelector('input');
  bar.querySelector('.import button').onclick = () => file.click();
  file.onchange = async () => {
    try {
      const d = JSON.parse(await file.files[0].text());
      if (!Array.isArray(d.tracks)) throw new Error('not a sound: it has no tracks');
      put(d);
      onDoc(d);
    } catch (e) { alert('Could not load it: ' + e.message); }
    file.value = '';
  };
  bar.querySelector('#reset').onclick = () => { if (confirm('Back to the default sound? (Export first to keep this one.)')) { localStorage.removeItem(STORE); onDoc({}); onStatus('the default sound', true); } };
  return { save: put };
}
