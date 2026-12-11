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
    <a href="#usage"><strong>See how to use it »</strong></a>
    <br />
    <br />
    <a href="https://github.com/Ap9091/on-repeat/issues/new?labels=bug">Report Bug</a>
    &middot;
    <a href="https://github.com/Ap9091/on-repeat/issues/new?labels=enhancement">Request Feature</a>
  </p>
</div>

<!-- TABLE OF CONTENTS -->
<details>
  <summary>Table of Contents</summary>
  <ol>
    <li>
      <a href="#about-the-project">About The Project</a>
      <ul>
        <li><a href="#built-with">Built With</a></li>
      </ul>
    </li>
    <li>
      <a href="#getting-started">Getting Started</a>
      <ul>
        <li><a href="#prerequisites">Prerequisites</a></li>
        <li><a href="#installation">Installation</a></li>
      </ul>
    </li>
    <li><a href="#usage">Usage</a></li>
    <li><a href="#how-it-works">How It Works</a></li>
    <li><a href="#roadmap">Roadmap</a></li>
    <li><a href="#contributing">Contributing</a></li>
    <li><a href="#license">License</a></li>
    <li><a href="#contact">Contact</a></li>
    <li><a href="#acknowledgments">Acknowledgments</a></li>
  </ol>
</details>

<!-- ABOUT THE PROJECT -->
## About The Project

[![On Repeat screenshot][product-screenshot]](https://github.com/Ap9091/on-repeat)

Some songs have one part you could listen to all day. The intro to Hoe Phase is mine. There's never a proper loop of it online, and the ones that exist have a gap or a click every time they restart.

So I built a tool for it. Drop in a song (or record it straight from a browser tab), drag over the part you want, and On Repeat turns it into a loop you can't hear the seam in:

* An AI model finds the beat and your selection snaps to whole bars
* Auto-find locks the end onto the exact spot that matches the start
* The seam is blended like a DJ would do it, then phase-locked and hidden under a drum hit
* Export 1 to 20 minutes of it as a WAV

It all runs in the browser. Nothing gets uploaded.

<p align="right">(<a href="#readme-top">back to top</a>)</p>

### Built With

* [![JavaScript][JavaScript]][JavaScript-url]
* [![Vite][Vite.js]][Vite-url]
* [![ONNX Runtime][ONNX]][ONNX-url]
* [![Vitest][Vitest]][Vitest-url]

Plus the Web Audio API, AudioWorklet and WebGPU. No framework.

<p align="right">(<a href="#readme-top">back to top</a>)</p>

<!-- GETTING STARTED -->
## Getting Started

### Prerequisites

* Node.js 18 or newer
* Chrome or Edge. Recording from a tab needs one of them, and WebGPU makes the beat tracker a lot faster (other browsers fall back to the CPU).

### Installation

1. Clone the repo
   ```sh
   git clone https://github.com/Ap9091/on-repeat.git
   cd on-repeat
   ```
2. Install packages
   ```sh
   npm install
   ```
3. Start the dev server
   ```sh
   npm run dev
   ```
4. Open [http://localhost:5173](http://localhost:5173)

To run the tests:
```sh
npm test
```

<p align="right">(<a href="#readme-top">back to top</a>)</p>

<!-- USAGE -->
## Usage

1. **Source.** Drop in an MP3, WAV or M4A. Or hit **Record from a tab**, pick the tab that's playing the song, and tick *Also share tab audio*. Recording is lossless and trims the silence at both ends.
2. **Select your part.** Drag across the waveform. With **SNAP** on `BAR` the loop is always a whole number of bars. Hit **Auto-find loop point** to lock the end in.
3. **Test it.** **Play on repeat** and listen.
4. **Transition.** Pick **DJ bass swap** or **Smooth**, set the blend length, and leave *Hide the seam under a drum hit* on.
5. **Export.** Pick a length and download.

If the beat grid looks wrong, use **TEMPO FIX**: `÷2` / `×2` for half or double time, `TAP` to tap the tempo yourself, `ONE ▸` to move bar 1.

| Key | Does |
| --- | --- |
| `Space` | Play / stop |
| `I` / `O` | Set the start / end at the playhead |
| `A` | Auto-find loop point |
| `T` | Tap tempo |

<p align="right">(<a href="#readme-top">back to top</a>)</p>

<!-- HOW IT WORKS -->
## How It Works

**Beat tracking.** A quick DSP pass (onset envelope + autocorrelation + comb filter) gives you a grid straight away. Then the [Beat This!](https://github.com/CPJKU/beat_this) model runs in a Web Worker with ONNX Runtime Web and replaces it when it's confident. A 3 minute song takes about 4 seconds on WebGPU. The spectrogram, chunking and peak picking are ported from the original Python and the tests check they give the same beats.

**Loop point.** Auto-find compares a window around the start with windows around the end (normalised cross-correlation, high-passed at 150 Hz so the drums decide). With a beat grid it rounds to whole bars first and then only fine-tunes by ±20 ms, so it never breaks the rhythm.

**The seam.**
* *DJ bass swap:* both sides are split at 150 Hz with a zero-phase filter. Highs crossfade, the bass swaps over in one go in the middle, so two kicks never stack.
* *Adaptive crossfade:* the curve depends on how alike the two sides are, so the volume doesn't dip or bump.
* *Phase lock:* the end gets nudged up to ±6 ms to the sample where both sides line up.
* *Hidden under a hit:* the join moves to 10 ms before the nearest strong drum hit, which masks it. It only does this if the hit repeats exactly.

**Recording.** Tab audio is pulled out raw with an AudioWorklet, with echo cancellation, noise suppression and auto-gain all switched off, and saved as WAV. No lossy compression.

<details>
  <summary>Regenerating the model</summary>

`tools/export_beat_this.py` exports the `small0` checkpoint to ONNX and checks it against PyTorch. `tools/make_beat_this_reference.py` writes the reference data the tests use. Both expect a checkout of [CPJKU/beat_this](https://github.com/CPJKU/beat_this) in `./repo` and `beat_this-small0.ckpt` next to them, with `torch`, `torchaudio`, `einops`, `rotary-embedding-torch`, `soxr`, `onnx` and `onnxruntime` installed.
</details>

<p align="right">(<a href="#readme-top">back to top</a>)</p>

<!-- ROADMAP -->
## Roadmap

- [x] Upload, pick a part, loop it, export WAV
- [x] Record from a browser tab
- [x] Beat grid with bar / beat snapping
- [x] Auto-find loop point
- [x] DJ bass swap and adaptive crossfade
- [x] AI beat tracking (Beat This!)
- [x] Phase lock and hiding the seam under a drum hit
- [ ] Suggested parts (intro, hook, drop) you can click
- [ ] Simple mode for first-time users
- [ ] Transition presets with A/B preview
- [ ] Endless mode that jumps between similar beats
- [ ] MP3 export and stem separation

See the [open issues](https://github.com/Ap9091/on-repeat/issues) for more.

<p align="right">(<a href="#readme-top">back to top</a>)</p>

<!-- CONTRIBUTING -->
## Contributing

Contributions are welcome. If you have an idea that would make this better, fork the repo and open a pull request, or just open an issue with the "enhancement" tag.

1. Fork the Project
2. Create your Feature Branch (`git checkout -b feature/AmazingFeature`)
3. Commit your Changes (`git commit -m 'Add some AmazingFeature'`)
4. Push to the Branch (`git push origin feature/AmazingFeature`)
5. Open a Pull Request

Please run `npm test` before you send it.

<p align="right">(<a href="#readme-top">back to top</a>)</p>

<!-- LICENSE -->
## License

Distributed under the MIT License. See `LICENSE` for more information.

The Beat This! model weights are MIT licensed by the Institute of Computational Perception, JKU Linz. See `public/models/BEAT_THIS_LICENSE.txt`.

<p align="right">(<a href="#readme-top">back to top</a>)</p>

<!-- CONTACT -->
## Contact

Ap9091 - [@Ap9091](https://github.com/Ap9091)

Project Link: [https://github.com/Ap9091/on-repeat](https://github.com/Ap9091/on-repeat)

<p align="right">(<a href="#readme-top">back to top</a>)</p>

<!-- ACKNOWLEDGMENTS -->
## Acknowledgments

* [Beat This! Accurate Beat Tracking Without DBN Postprocessing](https://arxiv.org/abs/2407.21658) by Francesco Foscarin, Jan Schlüter and Gerhard Widmer (ISMIR 2024)
* [ONNX Runtime Web](https://onnxruntime.ai)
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
[product-screenshot]: docs/screenshot.jpg
[JavaScript]: https://img.shields.io/badge/JavaScript-F7DF1E?style=for-the-badge&logo=javascript&logoColor=black
[JavaScript-url]: https://developer.mozilla.org/en-US/docs/Web/JavaScript
[Vite.js]: https://img.shields.io/badge/Vite-646CFF?style=for-the-badge&logo=vite&logoColor=white
[Vite-url]: https://vitejs.dev
[ONNX]: https://img.shields.io/badge/ONNX_Runtime-005CED?style=for-the-badge&logo=onnx&logoColor=white
[ONNX-url]: https://onnxruntime.ai
[Vitest]: https://img.shields.io/badge/Vitest-6E9F18?style=for-the-badge&logo=vitest&logoColor=white
[Vitest-url]: https://vitest.dev
