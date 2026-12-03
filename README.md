# Sound sequencer

The sound editor of a synced phone show (anikaNhugh's `/sound`), on its own: tracks of hits or notes per thread, each
sequenced here and voiced in ChucK, rendered to samples in the browser (WebChucK) and played in Web Audio. Runs fully
in the browser: the sound is saved in this browser; Export / Import move it as a `sound.json` (the same file the show
reads: `public/sheets/shared/sound.json`).

Everything but `share.js` is copied from the app by `./sync.sh`; `share.js` stands in for its server.
Run locally: `python3 -m http.server` here, then open http://localhost:8000.
