# On Repeat

Pick the best part of any song and loop it with no gaps. Drop in a track, drag across the waveform to choose the part you want, hear it loop, then download it as a long WAV.

Everything runs in your browser. Songs are never uploaded anywhere.

## How it works

1. **Source.** Drop an MP3, WAV or M4A, or hit **Record from a tab**: play the song in another tab, pick that tab in the share window, turn on "Also share tab audio", and stop when you have the part. The recording is lossless, silence at either end is trimmed automatically, and a live meter shows the input level (Chrome or Edge on a computer).
2. **Select your part.** Drag across the waveform. If the detected beat is off, use **TEMPO FIX**: `÷2` / `×2` for half or double time, `TAP` (or `T`) to tap the tempo, and `ONE ▸` to move bar 1 to the next beat. The app detects the tempo and draws a beat grid with bar numbers. **SNAP** to `BAR`, `BEAT` or `FREE`, and − / + moves an edge by one bar, one beat or 50 ms. Press **Auto-find loop point** (or `A`) to lock the end onto the most seamless spot. The **SEAM MATCH** meter shows how alike the audio around the start and end is.
3. **Test it.** Play on repeat with a live spectrum analyzer. Keys: `Space` play/stop, `I` / `O` set in/out at the playhead, `A` auto-find.
4. **Transition.** Choose **SMOOTH** or **DJ BASS SWAP** and set the blend length. The scope plots the actual gain curves.
5. **Export.** Get a 1–20 minute WAV of your part on repeat. What you hear in preview is exactly what you download.

## Under the hood

- **Lossless tab capture.** Echo cancellation, noise suppression and auto-gain are explicitly turned off (they smear drums and pump the level). Raw float samples come straight out of the stream through an AudioWorklet and are saved as WAV, with no Opus compression.
- **Centred seam.** The loop is exactly `end − start` long, and the blend straddles the loop point: the song running past the end fades out while the song leading into the start fades in. Snap to bars and the loop stays perfectly in time.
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

### Next
- Zoom into the waveform for precise cuts
- Render in a Web Worker with a progress bar
- MP3 export (1-hour loops at a small size)
- Auto-detect song sections (intro, hook, drop) with a self-similarity matrix
- Spectrogram view and key detection
- Save favourite loops in the browser

## Tech

Vanilla JavaScript, the Web Audio API and Vite. Tests use Vitest. No dependencies at runtime.

- `src/audio/loop.js`: loop engine (centred seam, adaptive law, DJ bass swap, NCC)
- `src/audio/dsp.js`: biquad and zero-phase filtering
- `src/audio/bpm.js`: multi-band onset envelope and tempo estimation
- `src/audio/beatgrid.js`: beat and bar grid fitting
- `src/audio/loopfinder.js`: auto-find loop point
- `src/audio/wav.js`, `export.js`: streaming 16-bit WAV export
- `src/audio/player.js`: playback with analyser
- `src/audio/recorder.js`, `pcm.js`: lossless tab capture (AudioWorklet), silence trimming
- `src/audio/tempo.js`: tap tempo and moving bar 1
- `src/selection.js`: snapping and nudge rules
- `src/ui/`: waveform, scopes, crystal background, view rendering
- `src/main.js`: app state and wiring
