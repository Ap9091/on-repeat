# On Repeat

Pick the best part of any song and loop it with no gaps. Drop in a track, drag across the waveform to choose the part you want, hear it loop, then download it as a long WAV.

Everything runs in your browser. Songs are never uploaded anywhere.

## How it works

1. **Drop a song, or record one.** Use an MP3, WAV or M4A from your computer, or hit **Record from a tab**: play the song in another tab, pick that tab in the share window, turn on "Also share tab audio", then stop when you've got the part you want. Only the sound is kept. Recording needs Chrome or Edge on a computer.
2. **Pick your part.** Drag across the waveform, then drag the handles or use − / + to fine-tune. Click anywhere on the waveform to play from that spot.
3. **Smooth the seam.** The end of your part crossfades into its start (equal-power blend), so there's no click or silence between plays. "Snap cuts to quiet points" moves each cut to the nearest zero crossing.
4. **Pick a length and download.** Choose from 1 to 20 minutes and get a WAV of your part on repeat, with a short fade-out at the end.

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

### Phase 2: sounds perfect
- Zoom into the waveform for precise cuts
- Detect the BPM and snap the selection to whole beats or bars
- "Find best loop": search near your end point for the spot that matches the start most closely
- Render in a Web Worker with a progress bar, so long exports don't freeze the page
- Fade-in and fade-out controls

### Phase 3: keep and share
- MP3 export (much smaller, so 1-hour loops become practical)
- Save favourite loops in the browser and reopen them later
- Keyboard shortcuts for nudging (←/→, Shift for bigger steps)
- Installable as an app (PWA), so it works offline

### Ideas for later
- A/B two loops and pick the better one
- Stitch several parts together (intro → hook → intro)
- Pitch or speed control (slowed and reverb mode)

## Tech

Vanilla JavaScript, the Web Audio API and Vite. Tests use Vitest.

- `src/audio/loop.js`: crossfade, loop cycle, zero-crossing snap, waveform peaks (pure functions)
- `src/audio/wav.js`: streaming 16-bit WAV encoder
- `src/audio/export.js`: renders the export
- `src/audio/player.js`: playback
- `src/audio/recorder.js`: records a tab's audio through the screen-share picker
- `src/ui/waveform.js`: canvas waveform and selection
- `src/main.js`: app state and wiring
