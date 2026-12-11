// Benchmark: measures what the README claims. Run with `npm run bench`.
//
// Everything runs on synthetic tracks with a known answer (exact tempo, beat
// positions, loop length), so every number below is checked against ground
// truth rather than eyeballed. Seeded, so the output is the same every run.

import { estimateBpm } from '../src/audio/bpm.js';
import { detectBeatGrid } from '../src/audio/beatgrid.js';
import { autoLoopEnd, seamMatch } from '../src/audio/loopfinder.js';
import { buildLoopCycle, ncc } from '../src/audio/loop.js';
import { planSeam } from '../src/audio/seam.js';
import { logMelSpectrogram } from '../src/ai/melspec.js';
import { postprocessMinimal } from '../src/ai/postprocess.js';
import { drumTrack } from '../test/fixtures.js';
import { REFERENCE, referenceSignal } from '../test/fixtures/beatThisReference.js';

const RATE = 22050;
let seed = 42;
const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;
const median = (xs) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];
const circular = (x, period) => {
  const m = ((x % period) + period) % period;
  return Math.min(m, period - m);
};
const pct = (n, d) => `${n}/${d} (${Math.round((100 * n) / d)}%)`;
const timed = (fn) => {
  const t0 = performance.now();
  const value = fn();
  return { value, ms: performance.now() - t0 };
};

function tempoAndGrid() {
  const bpms = [70, 75, 80, 87, 92, 100, 110, 120, 128, 140, 150, 160, 170];
  const rows = bpms.map((bpm, i) => {
    const lead = 0.1 + ((i * 0.137) % 0.5);
    const track = drumTrack({ bpm, seconds: 30, lead, rate: RATE });
    const estimate = estimateBpm(track, RATE);
    const grid = detectBeatGrid(track, RATE, estimate);
    const period = 60 / bpm;
    return {
      bpm,
      estimate,
      grid: grid.bpm,
      beatErrorMs: circular(grid.offset - lead, period) * 1000,
      downbeatOnKick: circular(grid.barOffset - lead, 2 * period) < 0.015,
    };
  });
  return {
    tempoWithinHalfBpm: rows.filter((r) => Math.abs(r.grid - r.bpm) <= 0.5).length,
    estimateWithinOneBpm: rows.filter((r) => Math.abs(r.estimate - r.bpm) <= 1).length,
    medianBeatErrorMs: median(rows.map((r) => r.beatErrorMs)),
    worstBeatErrorMs: Math.max(...rows.map((r) => r.beatErrorMs)),
    downbeatsOnKick: rows.filter((r) => r.downbeatOnKick).length,
    total: rows.length,
    rows,
  };
}

function autoFind() {
  const track = drumTrack({ bpm: 100, seconds: 60, lead: 0.37, rate: RATE });
  const grid = detectBeatGrid(track, RATE, estimateBpm(track, RATE));
  const bar = 4 * 0.6;
  const trials = Array.from({ length: 40 }, (_, i) => {
    const bars = [1, 2, 4, 8][i % 4];
    const start = Math.round((2 + rand() * 30) * RATE);
    const rough = start + Math.round((bars * bar + (rand() - 0.5) * 0.6) * RATE);
    const withGrid = autoLoopEnd(track, RATE, start, rough, grid);
    const noGrid = autoLoopEnd(track, RATE, start, rough, null);
    const exact = (end) => Math.abs((end - start) / RATE - bars * bar) < 0.002;
    return {
      exactWithGrid: exact(withGrid.end),
      exactNoGrid: exact(noGrid.end),
      before: Math.max(0, seamMatch(track, RATE, start, rough)),
      after: Math.max(0, seamMatch(track, RATE, start, withGrid.end)),
    };
  });
  return {
    exactWithGrid: trials.filter((t) => t.exactWithGrid).length,
    exactNoGrid: trials.filter((t) => t.exactNoGrid).length,
    meanMatchBefore: mean(trials.map((t) => t.before)),
    meanMatchAfter: mean(trials.map((t) => t.after)),
    total: trials.length,
  };
}

function bassSwap() {
  const rate = 44100;
  const bass = Float32Array.from({ length: rate * 3 }, (_, i) => Math.sin((2 * Math.PI * 50 * i) / rate));
  const start = rate;
  const halfPeriod = rate / 100;
  const rmsDb = (style, end) => {
    const { cycle, half } = buildLoopCycle([bass], start, end, 0.25 * rate, { style, sampleRate: rate });
    const c = cycle[0];
    const seam = [...c.subarray(c.length - half), ...c.subarray(0, half)];
    const rms = Math.sqrt(mean(seam.map((v) => v * v)));
    return 20 * Math.log10(rms / Math.SQRT1_2);
  };
  const inPhase = start + rate; // a whole number of bass cycles
  const outOfPhase = inPhase + halfPeriod; // the worst case: half a cycle off
  return {
    smoothInPhase: rmsDb('smooth', inPhase),
    djInPhase: rmsDb('dj', inPhase),
    smoothWorst: rmsDb('smooth', outOfPhase),
    djWorst: rmsDb('dj', outOfPhase),
  };
}

function phaseLock() {
  const period = RATE;
  const pattern = Float32Array.from({ length: period }, (_, i) => 0.5 * (rand() * 2 - 1) + 0.5 * Math.sin((2 * Math.PI * 100 * i) / RATE));
  const song = Float32Array.from({ length: period * 10 }, (_, i) => pattern[i % period]);
  const window = Math.round(0.05 * RATE);
  const trials = Array.from({ length: 40 }, () => {
    const start = Math.round((1 + rand() * 3) * RATE);
    const perfect = start + 4 * period;
    const off = Math.round((rand() - 0.5) * 0.01 * RATE); // ±5 ms
    const end = perfect + off;
    const seam = planSeam(song, RATE, start, end, { hideSeam: false });
    return {
      residual: Math.abs(end + seam.endShift - perfect),
      before: ncc(song, start - window / 2, song, end - window / 2, window),
      after: seam.correlation,
    };
  });
  return {
    exact: trials.filter((t) => t.residual === 0).length,
    meanBefore: mean(trials.map((t) => t.before)),
    meanAfter: mean(trials.map((t) => t.after)),
    total: trials.length,
  };
}

function seamOnHit() {
  const track = drumTrack({ bpm: 100, seconds: 60, lead: 0.37, rate: RATE });
  const grid = { period: 0.6, offset: 0.37, barOffset: 0.37 };
  const trials = Array.from({ length: 40 }, () => {
    const start = Math.round((2 + rand() * 30) * RATE);
    const end = start + Math.round(9.6 * RATE);
    const seam = planSeam(track, RATE, start, end, { style: 'dj', grid, hideSeam: true });
    const join = (start + seam.joinOffset) / RATE;
    return { onHit: seam.onHit, leadMs: seam.onHit ? (seam.hitTime - join) * 1000 : null, correlation: seam.correlation };
  });
  const hits = trials.filter((t) => t.onHit);
  return {
    onHit: hits.length,
    medianLeadMs: median(hits.map((t) => t.leadMs)),
    meanCorrelation: mean(trials.map((t) => t.correlation)),
    total: trials.length,
  };
}

function aiPortFidelity() {
  const spect = logMelSpectrogram(referenceSignal());
  let worst = 0;
  for (const [frame, values] of Object.entries(REFERENCE.sampleFrames)) {
    values.forEach((v, m) => (worst = Math.max(worst, Math.abs(spect.data[Number(frame) * 128 + m] - v))));
  }
  const { beats, downbeats } = postprocessMinimal(Float32Array.from(REFERENCE.beatLogits), Float32Array.from(REFERENCE.downbeatLogits));
  const same = (a, b) => a.length === b.length && a.every((x, i) => Math.abs(x - b[i]) < 1e-9);
  return {
    maxSpectDiff: worst,
    beatsIdentical: same(beats, REFERENCE.beats),
    downbeatsIdentical: same(downbeats, REFERENCE.downbeats),
    beats: beats.length,
    downbeats: downbeats.length,
  };
}

function speed() {
  const song = drumTrack({ bpm: 92, seconds: 180, lead: 0.3, rate: 44100 });
  const dsp = timed(() => detectBeatGrid(song, 44100, estimateBpm(song, 44100)));
  const at22k = drumTrack({ bpm: 92, seconds: 180, lead: 0.3, rate: 22050 });
  const spect = timed(() => logMelSpectrogram(at22k));
  return { dspGridMs: dsp.ms, spectrogramMs: spect.ms };
}

const results = {
  tempo: tempoAndGrid(),
  autoFind: autoFind(),
  bassSwap: bassSwap(),
  phaseLock: phaseLock(),
  seamOnHit: seamOnHit(),
  ai: aiPortFidelity(),
  speed: speed(),
};

const { tempo, autoFind: af, bassSwap: bs, phaseLock: pl, seamOnHit: sh, ai, speed: sp } = results;
const db = (x) => `${x >= 0 ? '+' : ''}${x.toFixed(1)} dB`;
console.log(`
Tempo + beat grid (DSP, ${tempo.total} tracks from 70 to 170 BPM)
  tempo within 0.5 BPM ........ ${pct(tempo.tempoWithinHalfBpm, tempo.total)}
  first estimate within 1 BPM . ${pct(tempo.estimateWithinOneBpm, tempo.total)}
  beat position error ......... median ${tempo.medianBeatErrorMs.toFixed(1)} ms, worst ${tempo.worstBeatErrorMs.toFixed(1)} ms
  bar starts on a kick ........ ${pct(tempo.downbeatsOnKick, tempo.total)}

Auto-find (${af.total} sloppy selections, end off by up to ±300 ms)
  exact bar length, with grid . ${pct(af.exactWithGrid, af.total)}
  exact bar length, no grid ... ${pct(af.exactNoGrid, af.total)}
  seam match .................. ${(af.meanMatchBefore * 100).toFixed(1)}% before -> ${(af.meanMatchAfter * 100).toFixed(1)}% after

DJ bass swap (50 Hz bass, 250 ms blend, level change at the seam)
  in phase .................... smooth ${db(bs.smoothInPhase)}, DJ ${db(bs.djInPhase)}
  worst case (half a cycle off) smooth ${db(bs.smoothWorst)}, DJ ${db(bs.djWorst)}

Phase lock (${pl.total} loops, end off by up to ±5 ms)
  back to the exact sample .... ${pct(pl.exact, pl.total)}
  match at the join ........... ${(pl.meanBefore * 100).toFixed(1)}% before -> ${(pl.meanAfter * 100).toFixed(1)}% after

Seam under a hit (${sh.total} four-bar loops starting at random points)
  seam moved onto a hit ....... ${pct(sh.onHit, sh.total)}
  join before the hit ......... median ${sh.medianLeadMs?.toFixed(1)} ms
  match kept .................. ${(sh.meanCorrelation * 100).toFixed(1)}% on average

Beat This! browser port vs the official Python code
  spectrogram, worst value .... ${ai.maxSpectDiff.toExponential(1)} off
  beats ....................... ${ai.beatsIdentical ? 'identical' : 'DIFFERENT'} (${ai.beats})
  downbeats ................... ${ai.downbeatsIdentical ? 'identical' : 'DIFFERENT'} (${ai.downbeats})

Speed (Node, one CPU core, 3 minute song)
  instant DSP grid ............ ${Math.round(sp.dspGridMs)} ms
  AI input spectrogram ........ ${Math.round(sp.spectrogramMs)} ms
`);
