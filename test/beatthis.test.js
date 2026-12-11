import { describe, test, expect } from 'vitest';
import { REFERENCE, referenceSignal } from './fixtures/beatThisReference.js';
import { logMelSpectrogram, melFilterbank, MEL } from '../src/ai/melspec.js';
import { chunkStarts, chunkAt, aggregateChunks, CHUNK, BORDER } from '../src/ai/chunks.js';
import { postprocessMinimal, deduplicatePeaks } from '../src/ai/postprocess.js';
import { gridFromBeats } from '../src/ai/gridfit.js';

describe('logMelSpectrogram (matches torchaudio LogMelSpect)', () => {
  const spect = logMelSpectrogram(referenceSignal());

  test('has the same number of frames', () => {
    expect(spect.frames).toBe(REFERENCE.frames);
    expect(spect.data).toHaveLength(REFERENCE.frames * MEL.nMels);
  });

  test('every frame sums to the same energy', () => {
    const worst = REFERENCE.frameSums.reduce((max, ref, f) => {
      let sum = 0;
      for (let m = 0; m < MEL.nMels; m++) sum += spect.data[f * MEL.nMels + m];
      return Math.max(max, Math.abs(sum - ref));
    }, 0);
    expect(worst).toBeLessThan(0.02);
  });

  test('individual bins match, including the reflect-padded edges', () => {
    for (const [frame, values] of Object.entries(REFERENCE.sampleFrames)) {
      const row = spect.data.subarray(Number(frame) * MEL.nMels, (Number(frame) + 1) * MEL.nMels);
      values.forEach((v, m) => expect(Math.abs(row[m] - v)).toBeLessThan(1e-3));
    }
  });

  test('filterbank covers 128 bands with triangular weights', () => {
    const bank = melFilterbank();
    expect(bank).toHaveLength(128);
    expect(bank.every((band) => band.weights.length > 0)).toBe(true);
  });
});

describe('chunking (matches split_piece / aggregate_prediction)', () => {
  test.each(Object.entries(REFERENCE.chunkStarts))('starts for %s frames', (frames, starts) => {
    expect(chunkStarts(Number(frames))).toEqual(starts);
  });

  test('pads the first chunk and a short piece with zeros at the borders', () => {
    const frames = 20;
    const data = Float32Array.from({ length: frames * 2 }, (_, i) => i + 1);
    const chunk = chunkAt({ data, frames, bins: 2 }, -BORDER);
    expect(chunk.frames).toBe(frames + 2 * BORDER);
    expect(chunk.data[0]).toBe(0);
    expect(chunk.data[BORDER * 2]).toBe(1);
  });

  test('keeps the first chunk where chunks overlap and drops the borders', () => {
    const frames = 3200;
    const starts = chunkStarts(frames);
    // Each fake prediction is the chunk number, so we can see who won.
    const preds = starts.map((_, i) => {
      const fill = new Float32Array(CHUNK).fill(i);
      return { beat: fill, downbeat: fill };
    });
    const { beat } = aggregateChunks(preds, starts, frames);
    expect(beat[0]).toBe(0);
    expect(beat[1481]).toBe(0);
    expect(beat[1482 + BORDER]).toBe(1);
    expect(beat[frames - 1]).toBe(2);
    expect(beat[1706 + BORDER + 10]).toBe(1); // overlap: the earlier chunk wins
  });
});

describe('postprocessMinimal (matches Postprocessor("minimal"))', () => {
  test('gives the same beats and downbeats as the Python code', () => {
    const { beats, downbeats } = postprocessMinimal(
      Float32Array.from(REFERENCE.beatLogits),
      Float32Array.from(REFERENCE.downbeatLogits),
    );
    expect(beats).toHaveLength(REFERENCE.beats.length);
    beats.forEach((b, i) => expect(b).toBeCloseTo(REFERENCE.beats[i], 9));
    expect(downbeats).toHaveLength(REFERENCE.downbeats.length);
    downbeats.forEach((d, i) => expect(d).toBeCloseTo(REFERENCE.downbeats[i], 9));
  });

  test('merges adjacent peaks into their average', () => {
    // Like the Python code, each new peak is compared with the running average.
    expect(deduplicatePeaks([3, 4, 10, 11, 12, 20])).toEqual([3.5, 10.5, 12, 20]);
    expect(deduplicatePeaks([])).toEqual([]);
  });
});

describe('gridFromBeats', () => {
  test('fits a steady grid through jittery, imperfect beats', () => {
    const all = Array.from({ length: 40 }, (_, k) => 0.26 + k * 0.5 + (((k * 7) % 5) - 2) * 0.002);
    const downbeats = all.filter((_, k) => k % 4 === 2);
    const beats = all
      .filter((_, k) => k !== 17) // one missed beat
      .concat([9.01]) // one false beat
      .sort((a, b) => a - b);
    const grid = gridFromBeats(beats, downbeats);
    expect(grid.bpm).toBeCloseTo(120, 1);
    expect(grid.offset).toBeCloseTo(0.26, 2);
    expect(grid.barOffset).toBeCloseTo(1.26, 2);
    expect(grid.confidence).toBeGreaterThan(0.9);
    expect(grid.source).toBe('ai');
  });

  test('fits the beats from the reference run', () => {
    const grid = gridFromBeats(REFERENCE.beats, REFERENCE.downbeats);
    expect(grid.bpm).toBeCloseTo(120, 0);
    expect(grid.offset).toBeCloseTo(0.26, 2);
  });

  test('stays locked over a whole song even though the AI rounds beats to 20 ms frames', () => {
    const period = 60 / 87;
    const beats = Array.from({ length: 260 }, (_, k) => Math.round((0.61 + k * period) * 50) / 50);
    const downbeats = beats.filter((_, k) => k % 4 === 0);
    const grid = gridFromBeats(beats, downbeats);
    expect(grid.bpm).toBeCloseTo(87, 1);
    expect(grid.confidence).toBeGreaterThan(0.95);
    expect(grid.barOffset).toBeCloseTo(0.61, 1);
  });

  test('needs enough beats to trust', () => {
    expect(gridFromBeats([0.5, 1, 1.5], [])).toBeNull();
  });
});
