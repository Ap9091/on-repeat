# On Repeat

Pick the best part of any song and loop it with no gaps. Drop in a track, drag across the waveform to choose the part you want, hear it loop, then download it as a long WAV.

Everything runs in your browser. Songs are never uploaded anywhere.

## How it works

1. **Source.** Drop an MP3, WAV or M4A, or hit **Record from a tab**: play the song in another tab, pick that tab in the share window, turn on "Also share tab audio", and stop when you have the part. The recording is lossless, silence at either end is trimmed automatically, and a live meter shows the input level (Chrome or Edge on a computer).
2. **Select your part.** Drag across the waveform. If the detected beat is off, use **TEMPO FIX**: `÷2` / `×2` for half or double time, `TAP` (or `T`) to tap the tempo, and `ONE ▸` to move bar 1 to the next beat. The app detects the tempo and draws a beat grid with bar numbers. **SNAP** to `BAR`, `BEAT` or `FREE`, and − / + moves an edge by one bar, one beat or 50 ms. Press **Auto-find loop point** (or `A`) to lock the end onto the most seamless spot. The **SEAM MATCH** meter shows how alike the audio around the start and end is.
3. **Test it.** Play on repeat with a live spectrum analyzer. Keys: `Space` play/stop, `I` / `O` set in/out at the playhead, `A` auto-find.
4. **Transition.** Choose **SMOOTH** or **DJ BASS SWAP** and set the blend length. The scope plots the actual gain curves. Every loop is phase-locked automatically, and with **Hide the seam under a drum hit** on, the join moves to just before a nearby hit. A report line says exactly where the seam went.
5. **Export.** Get a 1–20 minute WAV of your part on repeat. What you hear in preview is exactly what you download.

## Under the hood

- **AI beat tracking.** When a song loads, an instant DSP grid appears straight away. In the background, the **Beat This!** neural network (small model, 2.1M parameters, 10.5 MB) analyses the song in a Web Worker using ONNX Runtime Web: WebGPU when available, with a WebAssembly fallback. A 3-minute song takes about 4 s on WebGPU. The browser port reproduces the original exactly: log-mel spectrogram, 30 s chunking with border handling, and peak picking all match the official Python output in the tests. The AI's beats are then fitted to a steady grid with robust least squares. If the AI isn't sure, or fails, the instant grid stays.
- **Lossless tab capture.** Echo cancellation, noise suppression and auto-gain are explicitly turned off (they smear drums and pump the level). Raw float samples come straight out of the stream through an AudioWorklet and are saved as WAV, with no Opus compression.
- **Centred seam.** The loop is exactly `end − start` long, and the blend straddles the loop point: the song running past the end fades out while the song leading into the start fades in. Snap to bars and the loop stays perfectly in time.
- **Phase lock.** For every loop, the end is nudged by up to ±6 ms to the sample where the audio either side of the join lines up best (normalised cross-correlation over a 50 ms window; highs only in DJ mode). That removes the phasing and doubled transients a few-ms mismatch causes inside a blend.
- **Seam under a hit.** A loud transient masks what happens just before it, so the join moves to 10 ms before the strongest drum hit within a beat of the start. The loop still repeats every `end − start`; only the splice point moves. Playback is an intro that plays once followed by a looping region (Web Audio loop points), and export uses the same plan. A hit is only used if the match there stays as good, so a hit that doesn't repeat exactly (a live drummer, say) is skipped.
- **Adaptive crossfade law.** The gains satisfy `g_out² + g_in² + 2·r·g_out·g_in = 1`, where `r` is the measured correlation of the two sides. That gives equal power for unrelated audio and equal gain for identical audio, so there's no dip or bump at the seam.
- **DJ bass swap.** Both sides are split at 150 Hz with a zero-phase (forward-backward) 24 dB/oct low-pass, and highs = signal − lows, so the bands rebuild the signal exactly. The highs crossfade while the bass swaps over in 24 ms at the centre, so two kicks or basslines never stack or cancel.
- **Tempo detection.** A multi-band onset envelope (lows < 150 Hz, highs > 3 kHz, full range; 40 ms windows; rectified log-energy flux) feeds an autocorrelation with a log-normal tempo prior centred on 110 BPM.
- **Beat grid.** A comb filter over the whole song searches ±1 BPM in 0.02 steps at every phase, then refines the phase to ¼ frame (≈1 ms). The downbeat is the beat position with the strongest kicks (low-band onsets).
- **Auto-find.** Normalised cross-correlation between a 200 ms window at the start and candidate windows at the end, high-passed at 150 Hz so drums decide the timing. It runs a coarse pass at 4 kHz and then a sample-exact pass. With a grid, the loop is rounded to whole bars and only fine-tuned within ±20 ms, so it never trades rhythm for a better waveform match.

## Run it

```bash
npm install
npm run dev
```

```bash
npm test
```

## Roadmap

### Phase 1: the core loop ✅
- Drag-and-drop upload, waveform, drag to select, draggable handles
- Song playback and seamless loop preview (Space to play or stop)
- Crossfade "blend" slider and snapping to zero crossings
- WAV export from 1 to 20 minutes

### Phase 2: sounds perfect ✅
- Beat grid with BAR / BEAT / FREE snapping
- Auto-find the perfect loop point
- DJ bass-swap transition and adaptive crossfade

### Phase 3: AI ✅
- Beat This! AI beat and downbeat tracking in the browser

### Phase 4: invisible seams ✅
- Phase lock on every loop
- Seam hidden under a drum hit

### Next
- Zoom into the waveform for precise cuts
- Render in a Web Worker with a progress bar
- MP3 export (1-hour loops at a small size)
- Auto-detect song sections (intro, hook, drop) with a self-similarity matrix
- Spectrogram view and key detection
- Save favourite loops in the browser

## Credits

- Beat tracking model: **Beat This!** by Francesco Foscarin, Jan Schlüter and Gerhard Widmer (Institute of Computational Perception, JKU Linz), from the ISMIR 2024 paper *"Beat This! Accurate Beat Tracking Without DBN Postprocessing"*. Code and weights are MIT-licensed: see `public/models/BEAT_THIS_LICENSE.txt` and https://github.com/CPJKU/beat_this.
- Inference: [ONNX Runtime Web](https://onnxruntime.ai) (MIT).

### Regenerating the model

`tools/export_beat_this.py` exports the `small0` checkpoint to ONNX and checks it against PyTorch. `tools/make_beat_this_reference.py` produces the reference outputs used by `test/beatthis.test.js`. Both expect a checkout of `CPJKU/beat_this` in `./repo` and the checkpoint `beat_this-small0.ckpt` next to them, with `torch`, `torchaudio`, `einops`, `rotary-embedding-torch`, `soxr`, `onnx` and `onnxruntime` installed.

## Tech

Vanilla JavaScript, the Web Audio API and Vite. Tests use Vitest. The only runtime dependency is ONNX Runtime Web, for the AI beat tracker.

- `src/audio/loop.js`: loop engine (centred seam, adaptive law, DJ bass swap, NCC)
- `src/audio/dsp.js`: biquad and zero-phase filtering
- `src/audio/bpm.js`: multi-band onset envelope and tempo estimation
- `src/audio/beatgrid.js`: beat and bar grid fitting
- `src/audio/loopfinder.js`: auto-find loop point
- `src/audio/seam.js`: phase lock and seam placement under a hit
- `src/audio/wav.js`, `export.js`: streaming 16-bit WAV export
- `src/audio/player.js`: playback with analyser
- `src/audio/recorder.js`, `pcm.js`: lossless tab capture (AudioWorklet), silence trimming
- `src/audio/tempo.js`: tap tempo and moving bar 1
- `src/ai/`: Beat This! in the browser (mel spectrogram, chunking, peak picking, grid fit, worker)
- `src/selection.js`: snapping and nudge rules
- `src/ui/`: waveform, scopes, crystal background, view rendering
- `src/main.js`: app state and wiring
