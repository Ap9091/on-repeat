<a id="readme-top"></a>

<!-- PROJECT SHIELDS -->
[![Stargazers][stars-shield]][stars-url]
[![Forks][forks-shield]][forks-url]
[![Issues][issues-shield]][issues-url]
[![MIT License][license-shield]][license-url]

<!-- PROJECT LOGO -->
<br />
<div align="center">
  <a href="https://github.com/Ap9091/on-repeat">
    <img src="public/vinyl.png" alt="Logo" width="96" height="96">
  </a>

<h3 align="center">On Repeat</h3>

  <p align="center">
    Loop the best part of any song, forever, without hearing the cut.
    <br />
    <a href="#getting-started"><strong>Run it locally »</strong></a>
    <br />
    <br />
    <a href="#results">Results</a>
    &middot;
    <a href="https://github.com/Ap9091/on-repeat/issues/new?labels=bug">Report Bug</a>
    &middot;
    <a href="https://github.com/Ap9091/on-repeat/issues/new?labels=enhancement">Request Feature</a>
  </p>
</div>

> **Main takeaway:** drag roughly over the part you like and On Repeat makes it an exact loop. On 40 sloppy selections with the end off by up to 300 ms, auto-find landed on the exact bar length 39 times, and the match at the loop point went from 4.5% to 94.9%. The seam is then phase-locked to the sample and tucked 10 ms before a drum hit, and the AI beat tracker that drives all of it gives the same beats in the browser as the original research code.

### The idea in 30 seconds

- **Who it's for.** Anyone with a song that has one part they want to hear over and over: an intro, a beat switch, a hook.
- **What it does.** You give it a song (a file, or a recording of a browser tab). An AI model finds the beats and bars, you drag over the part you want, and it builds a loop where you can't hear where it restarts. Then it exports it as a WAV, from 1 to 20 minutes long.
- **Why it sounds right.** The loop is always a whole number of bars, the end is matched to the start sample for sample, and the join is blended like a DJ mix and hidden under a drum hit. Every one of those steps is measured in the [results](#results) below.
- **Where it runs.** Entirely in your browser. Songs never get uploaded anywhere.

![On Repeat looping four bars of a 92 BPM beat, with the AI beat grid locked and a 97.5% seam match](docs/screenshot.jpg)

<!-- TABLE OF CONTENTS -->
<details>
  <summary>Table of Contents</summary>
  <ol>
    <li><a href="#the-problem">The Problem</a></li>
    <li><a href="#what-i-built">What I Built</a></li>
    <li><a href="#whats-different">What's Different</a></li>
    <li><a href="#how-it-works">How It Works</a></li>
    <li><a href="#results">Results</a></li>
    <li><a href="#what-i-learned">What I Learned</a></li>
    <li><a href="#limitations">Limitations</a></li>
    <li>
      <a href="#getting-started">Getting Started</a>
      <ul>
        <li><a href="#prerequisites">Prerequisites</a></li>
        <li><a href="#installation">Installation</a></li>
        <li><a href="#scripts">Scripts</a></li>
      </ul>
    </li>
    <li><a href="#usage">Usage</a></li>
    <li><a href="#project-structure">Project Structure</a></li>
    <li><a href="#built-with">Built With</a></li>
    <li><a href="#roadmap">Roadmap</a></li>
    <li><a href="#contributing">Contributing</a></li>
    <li><a href="#license">License</a></li>
    <li><a href="#contact">Contact</a></li>
    <li><a href="#acknowledgments">Acknowledgments</a></li>
  </ol>
</details>

## The Problem

Some songs have one part you could listen to all day. For me it's the intro to Hoe Phase. There's no proper loop of it anywhere, and every "loop" I found online has the same problem: when it restarts you hear it. There's a gap, a click, a drum hit that comes in late, or the bass suddenly doubles up for a moment.

That happens because a good loop is harder than it looks:

1. **The length has to be exact.** If a loop is even 20 ms longer or shorter than a whole number of bars, the beat stumbles every time it comes around.
2. **The two ends have to line up.** The last moment of the loop and the first one have to be the same sound at the same point in its wave. A few milliseconds off and the blend sounds hollow or doubled.
3. **The join needs to be blended, but carefully.** Fade the end into the start and two basslines play at once. If they're out of phase, they cancel and the bass drops out for a moment.
4. **Your ears are good at hearing the join.** A splice in a quiet spot is easy to hear. The same splice right before a snare hit is close to invisible.

Doing all of that by hand in an audio editor takes ages. DJs do it live with expensive gear. I wanted it to take ten seconds.

<p align="right">(<a href="#readme-top">back to top</a>)</p>

## What I Built

**What goes in:** an MP3, WAV or M4A, or audio recorded straight from a browser tab (for when the song is only on a website).

**What comes out:** a preview you can listen to on repeat, and a 1 to 20 minute WAV of your part looping.

**What happens in between:**

1. **Beats.** A fast DSP pass draws a beat grid straight away. In the background, the [Beat This!](https://github.com/CPJKU/beat_this) neural network listens to the whole song and replaces the grid when it's confident. Bar numbers show up on the waveform.
2. **Selection.** You drag over the part you want. With snapping on, it always covers whole bars. **Auto-find** then moves the end onto the exact spot that sounds most like the start.
3. **Seam.** The join is phase-locked (nudged up to ±6 ms to the best sample), moved to just before a drum hit, and blended either smoothly or DJ style (highs crossfade, bass swaps over in one go).
4. **Playback and export.** The preview and the WAV use exactly the same plan: the start plays once, then the loop repeats.

**A real example.** That's the screenshot above. On a 60 second, 92 BPM beat, the AI grid locked at 92.00 BPM with every beat on the grid. I dragged roughly over four bars, starting at 0:10.82. Auto-find set the end to 0:21.25, a loop of 10.43 s, which is exactly 16.00 beats (4.00 bars). The seam match was 97.5%, and the end only needed to move 0.2 ms.

<p align="right">(<a href="#readme-top">back to top</a>)</p>

## What's Different

The pieces exist on their own. I couldn't find anything that puts them together for this one job:

| | Loops a part | Snaps to the beat | Finds the loop point for you | Hides the seam | Exports a long file | Free, in the browser |
|---|:-:|:-:|:-:|:-:|:-:|:-:|
| Video loopers (loop a timestamp) | ✓ | | | | | ✓ |
| Audio editors | ✓ (by hand) | | | by hand | ✓ | some |
| DJ software | ✓ | ✓ | | live mixing | | |
| **On Repeat** | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |

<p align="right">(<a href="#readme-top">back to top</a>)</p>

## How It Works

```mermaid
flowchart LR
  A[Song file or<br/>tab recording] --> B[Decode + mix to mono]
  B --> C[DSP grid<br/>instant]
  B --> D[Beat This! AI<br/>Web Worker, WebGPU]
  C --> G[Beat grid<br/>bars + downbeats]
  D --> G
  G --> S[Your selection<br/>snapped to bars]
  S --> F[Auto-find<br/>exact loop length]
  F --> P[Phase lock<br/>±6 ms]
  P --> H[Seam under a hit<br/>10 ms before it]
  H --> X[Blend<br/>smooth or DJ bass swap]
  X --> O[Preview loop<br/>and WAV export]
```

**1. The instant grid (DSP).** The song is split into lows (under 150 Hz, kicks and bass), highs (over 3 kHz, snares and hats) and the full range. For each band I measure how sharply the loudness rises every 5 ms, over a 40 ms window. Autocorrelation of that onset curve gives the tempo, with a gentle preference for normal tempos. A comb filter then sweeps ±1 BPM in 0.02 steps across the whole song to pin the tempo and where the beats fall. The bar start is the beat position with the strongest kicks. It takes about 0.1 s for a 3 minute song.

**2. The AI grid (Beat This!).** Beat This! is a beat and downbeat tracker from JKU Linz (ISMIR 2024). I exported the small version (2.1M parameters) to ONNX. Its output matched PyTorch to about 0.00002. Then I ported the rest to JavaScript: the log-mel spectrogram, cutting the song into 30 s chunks with overlapping edges, and picking the peaks. It runs in a Web Worker with ONNX Runtime Web, using WebGPU when it can and the CPU when it can't. The beats it finds go through a robust straight-line fit to get a steady grid. If the AI isn't sure, or fails, or takes longer than 60 s, the DSP grid stays.

**3. Auto-find.** I compare a 200 ms window around the start with windows around possible ends. The score is normalised cross-correlation, high-passed at 150 Hz so the drums decide the timing instead of the bass. A coarse pass at 4 kHz finds the area, then a sample-exact pass finds the spot. With a beat grid, it rounds the loop to whole bars first and only fine-tunes by ±20 ms, so it can never trade the rhythm for a slightly better waveform match.

**4. The seam.**
- *Phase lock:* the end is nudged by up to ±6 ms to the sample where the 50 ms either side of the join line up best.
- *Under a hit:* the join moves to 10 ms before the strongest drum hit within a beat of the start, because a loud hit masks what comes just before it. It only moves if the match there is just as good, so a hit that doesn't repeat exactly (a live drummer, say) is left alone.
- *DJ bass swap:* both sides are split at 150 Hz with a zero-phase filter, so the two bands add back up to exactly the original. The highs crossfade, and the bass swaps from one side to the other in 24 ms right in the middle, so two basslines never play at once.
- *Adaptive crossfade:* the fade curve depends on how alike the two sides are (`out² + in² + 2·r·out·in = 1`). That's equal power when they're different and equal gain when they're the same, so the volume doesn't dip or bump.

**5. Playback and export.** The plan is an intro that plays once, then a loop region. The preview uses Web Audio loop points and the export uses the same plan, so what you hear is exactly what you download. WAVs are written 16-bit, streaming the samples straight into the file.

**6. Recording a tab.** The tab's audio comes out raw through an AudioWorklet, with echo cancellation, noise suppression and auto-gain all switched off. Those are made for voice calls and they smear hi-hats and pump the volume. It's saved as WAV with no lossy compression, and the silence before you pressed play is trimmed off.

<details>
  <summary>Regenerating the AI model</summary>

`tools/export_beat_this.py` exports the `small0` checkpoint to ONNX and checks it against PyTorch at several input lengths. `tools/make_beat_this_reference.py` writes the reference data the tests compare against. Both expect a checkout of [CPJKU/beat_this](https://github.com/CPJKU/beat_this) in `./repo` and `beat_this-small0.ckpt` next to them, with `torch`, `torchaudio`, `einops`, `rotary-embedding-torch`, `soxr`, `onnx` and `onnxruntime` installed.
</details>

<p align="right">(<a href="#readme-top">back to top</a>)</p>

## Results

Everything here comes from `npm run bench`. It runs on synthetic tracks where the right answer is known exactly (the tempo, where every beat is, how long the loop should be), so every number is checked against the truth instead of by ear. The random parts are seeded, so you get the same numbers every time.

| What | Test | Result |
|---|---|---|
| Tempo | 13 tracks from 70 to 170 BPM | 12/13 within 0.5 BPM |
| Beat positions | same 13 tracks | median error 0.8 ms, worst 3.3 ms |
| Bar starts | same 13 tracks | 13/13 start on a kick |
| Auto-find, with grid | 40 selections, end off by up to ±300 ms | 39/40 exact bar length (within 2 ms) |
| Auto-find, no grid | same 40 | 38/40 exact |
| Seam match | same 40 | 4.5% before, 94.9% after |
| Phase lock | 40 loops, end off by up to ±5 ms | 40/40 back to the exact sample |
| Match at the join | same 40 | 0.0% before, 100.0% after |
| Seam under a hit | 40 four-bar loops starting at random points | 40/40 moved, median 10.0 ms before the hit |
| Bass at the seam, in phase | 50 Hz bass, 250 ms blend | smooth -0.0 dB, DJ -0.0 dB |
| Bass at the seam, worst case | bass half a cycle out of phase | smooth **-4.4 dB** dip, DJ **-0.3 dB** |
| AI port | official Python vs browser, same audio | spectrogram within 0.00008, beats and downbeats identical |

**About the misses.** The tempo miss was a 70 BPM track read as 140. That's double time, the most common mistake beat trackers make, and it's what the `÷2` button is for. The auto-find misses were 1 and 2 bar loops that start in a quiet gap between hits where the bassline has moved to a different note. Even the "correct" end only matches 1 to 2% there, so there's nothing good to find.

**Speed.** On a 3 minute song, the DSP grid takes about 0.1 s and the AI's spectrogram about 0.4 s (one CPU core, in Node). The full AI analysis took 3.7 to 4.0 s on WebGPU in a Chromium browser on an Apple Silicon Mac, and about 16 s on the CPU fallback.

**Tests.** 132 unit tests cover the loop engine, filters, tempo and grid, auto-find, seam planning, recording helpers, WAV export, and the AI port against reference output from the original Python code.

<p align="right">(<a href="#readme-top">back to top</a>)</p>

## What I Learned

Most of the work was finding out why something that looked right sounded wrong. A few of the bugs that taught me the most:

1. **The bass broke the tempo detector.** My first detector measured loudness in 5 ms slices. On a track with a held bass note it said 173.5 BPM instead of 100, because a slice that short catches the bass wave going up and down and that looks like a beat. Splitting into bands and using 40 ms windows fixed it, and the tests now cover 75, 100, 128 and 140 BPM tracks with a bassline.
2. **Bar 1 landed on the snare.** Snares and kicks look equally loud across the full range, so the downbeat was a coin flip. Kicks live in the lows, so the downbeat now comes from the low band only.
3. **Auto-find chased the bass instead of the drums.** It made a loop 80 ms too long (16.13 beats instead of 16) because it lined up the bass wave. On repeat that's a stumble every time. Scoring above 150 Hz and keeping the bar length fixed solved it.
4. **The AI was right but my maths drifted.** The model reports beats rounded to 20 ms frames. My first line fit through them started from a guess that was 1% off. Over a 3 minute song that added up to 88.27 BPM instead of 87, with only 21% of beats on the grid. Numbering the beats gap by gap first fixed it: 87.00 BPM, 100% on the grid.
5. **Multithreading froze the AI at 25%.** ONNX Runtime's threaded mode hung inside the Web Worker. WebGPU doesn't need CPU threads anyway, so it runs single-threaded now, with a 60 s watchdog just in case.
6. **Tab recordings sounded bad because the browser treated music like a phone call.** Noise suppression thinks hi-hats are noise. Turning every bit of processing off and grabbing raw samples made the recordings clean and the beat detection work on them.
7. **My test track had a bug too.** The drum hits in my synthetic test song slipped by one sample now and then through floating-point rounding. That made perfect loops look like bad matches, and it nearly had me "fixing" code that was fine. The test track is now built like a drum machine, with every hit placed at a whole sample.

<p align="right">(<a href="#readme-top">back to top</a>)</p>

## Limitations

- **The results are on synthetic tracks.** They're measured against exact ground truth, but real songs are messier. Beat This! was trained and tested on real music, which helps, but I haven't run a large benchmark on real songs yet.
- **The grid assumes a steady tempo.** That's true for almost all produced music. Live recordings that speed up and slow down won't lock as well, and the AI will often say it isn't sure.
- **Half and double tempo.** Like every beat tracker, it can read a song at twice or half its tempo. The `÷2` and `×2` buttons fix it in one click.
- **Recording a tab** needs Chrome or Edge on a computer, and it records in real time.
- **WAV files are big.** A 20 minute loop is about 200 MB. MP3 export is on the roadmap.
- **Use it for your own listening.** Songs are copyrighted, so don't share or upload what you loop or record.

<p align="right">(<a href="#readme-top">back to top</a>)</p>

## Getting Started

### Prerequisites

* Node.js 18 or newer
* Chrome or Edge. Tab recording needs one of them, and WebGPU makes the AI beat tracker about 4 times faster. Other browsers work, just with the CPU fallback.

### Installation

1. Clone the repo
   ```sh
   git clone https://github.com/Ap9091/on-repeat.git
   cd on-repeat
   ```
2. Install packages (this also copies ONNX Runtime's WebAssembly files into `public/ort`)
   ```sh
   npm install
   ```
3. Start the dev server
   ```sh
   npm run dev
   ```
4. Open [http://localhost:5173](http://localhost:5173)

### Scripts

| Command | Does |
|---|---|
| `npm run dev` | Dev server with hot reload |
| `npm test` | Run the unit tests |
| `npm run coverage` | Tests with a coverage report |
| `npm run bench` | Re-run the measurements in [Results](#results) |
| `npm run build` | Production build into `dist/` |

<p align="right">(<a href="#readme-top">back to top</a>)</p>

## Usage

1. **Source.** Drop in a song, or hit **Record from a tab**, pick the tab that's playing it, and tick *Also share tab audio*. Play the part you want with a bit extra on each side, then press **Stop**.
2. **Select your part.** Wait for `AI GRID` to appear next to the BPM, then drag over the part. Keep **SNAP** on `BAR` and hit **Auto-find loop point**.
3. **Test it.** Press **Play on repeat** and listen to the join a few times.
4. **Transition.** **DJ bass swap** works best for anything with a bassline. Leave *Hide the seam under a drum hit* on. The line under it tells you where the seam went.
5. **Export.** Pick a length and press **Download loop**.

**If the beat grid is off:** `÷2` / `×2` fixes half or double tempo. `TAP` (or the `T` key) lets you tap along four or more times. `ONE ▸` moves bar 1 to the next beat.

| Key | Does |
|---|---|
| `Space` | Play / stop |
| `I` / `O` | Set the start / end at the playhead |
| `A` | Auto-find loop point |
| `T` | Tap tempo |

<p align="right">(<a href="#readme-top">back to top</a>)</p>

## Project Structure

```
src/
  ai/          Beat This! in the browser: spectrogram, chunking, peak picking, grid fit, worker
  audio/       loop engine, filters, tempo + beat grid, auto-find, seam planner,
               player, tab recorder, WAV export
  ui/          waveform, spectrum + crossfade scopes, crystal background, view
  selection.js snapping and nudge rules
  main.js      app state and wiring
test/          unit tests + reference data from the original Python code
tools/         benchmark, model export and reference scripts
public/models  the ONNX model and its license
```

<p align="right">(<a href="#readme-top">back to top</a>)</p>

## Built With

* [![JavaScript][JavaScript]][JavaScript-url]
* [![Vite][Vite.js]][Vite-url]
* [![ONNX Runtime][ONNX]][ONNX-url]
* [![Vitest][Vitest]][Vitest-url]

Plus the Web Audio API, AudioWorklet, Web Workers and WebGPU. No UI framework.

<p align="right">(<a href="#readme-top">back to top</a>)</p>

## Roadmap

- [x] Upload, pick a part, loop it, export WAV
- [x] Record from a browser tab, losslessly
- [x] Beat grid with bar and beat snapping
- [x] Auto-find loop point
- [x] DJ bass swap and adaptive crossfade
- [x] AI beat tracking (Beat This!)
- [x] Phase lock and hiding the seam under a drum hit
- [ ] Suggested parts (intro, hook, drop) you can click
- [ ] Simple mode for first-time users
- [ ] Transition presets with A/B preview
- [ ] Endless mode that jumps between similar beats
- [ ] MP3 export and stem separation
- [ ] A benchmark on real songs with hand-labelled beats

See the [open issues](https://github.com/Ap9091/on-repeat/issues) for more.

<p align="right">(<a href="#readme-top">back to top</a>)</p>

## Contributing

Contributions are welcome. If you have an idea that would make this better, fork the repo and open a pull request, or open an issue with the "enhancement" tag.

1. Fork the Project
2. Create your Feature Branch (`git checkout -b feature/AmazingFeature`)
3. Commit your Changes (`git commit -m 'Add some AmazingFeature'`)
4. Push to the Branch (`git push origin feature/AmazingFeature`)
5. Open a Pull Request

Please run `npm test` (and `npm run bench` if you touch the audio code) before you send it.

<p align="right">(<a href="#readme-top">back to top</a>)</p>

## License

Distributed under the MIT License. See `LICENSE` for more information.

The Beat This! model weights are MIT licensed by the Institute of Computational Perception, JKU Linz. See `public/models/BEAT_THIS_LICENSE.txt`.

<p align="right">(<a href="#readme-top">back to top</a>)</p>

## Contact

Ap9091 - [@Ap9091](https://github.com/Ap9091)

Project Link: [https://github.com/Ap9091/on-repeat](https://github.com/Ap9091/on-repeat)

<p align="right">(<a href="#readme-top">back to top</a>)</p>

## Acknowledgments

* Foscarin, Schlüter and Widmer, [Beat This! Accurate Beat Tracking Without DBN Postprocessing](https://arxiv.org/abs/2407.21658), ISMIR 2024, and their [code and weights](https://github.com/CPJKU/beat_this)
* [ONNX Runtime Web](https://onnxruntime.ai), for running the model in the browser
* Robert Bristow-Johnson's Audio EQ Cookbook, for the biquad filter formulas
* [Best-README-Template](https://github.com/othneildrew/Best-README-Template)
* [Shields.io](https://shields.io)

<p align="right">(<a href="#readme-top">back to top</a>)</p>

<!-- MARKDOWN LINKS & IMAGES -->
[stars-shield]: https://img.shields.io/github/stars/Ap9091/on-repeat.svg?style=for-the-badge
[stars-url]: https://github.com/Ap9091/on-repeat/stargazers
[forks-shield]: https://img.shields.io/github/forks/Ap9091/on-repeat.svg?style=for-the-badge
[forks-url]: https://github.com/Ap9091/on-repeat/network/members
[issues-shield]: https://img.shields.io/github/issues/Ap9091/on-repeat.svg?style=for-the-badge
[issues-url]: https://github.com/Ap9091/on-repeat/issues
[license-shield]: https://img.shields.io/github/license/Ap9091/on-repeat.svg?style=for-the-badge
[license-url]: https://github.com/Ap9091/on-repeat/blob/main/LICENSE
[JavaScript]: https://img.shields.io/badge/JavaScript-F7DF1E?style=for-the-badge&logo=javascript&logoColor=black
[JavaScript-url]: https://developer.mozilla.org/en-US/docs/Web/JavaScript
[Vite.js]: https://img.shields.io/badge/Vite-646CFF?style=for-the-badge&logo=vite&logoColor=white
[Vite-url]: https://vitejs.dev
[ONNX]: https://img.shields.io/badge/ONNX_Runtime-005CED?style=for-the-badge&logo=onnx&logoColor=white
[ONNX-url]: https://onnxruntime.ai
[Vitest]: https://img.shields.io/badge/Vitest-6E9F18?style=for-the-badge&logo=vitest&logoColor=white
[Vitest-url]: https://vitest.dev
