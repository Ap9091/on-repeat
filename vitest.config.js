import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    coverage: {
      include: ['src/audio/loop.js', 'src/audio/wav.js', 'src/audio/export.js', 'src/audio/bpm.js', 'src/audio/beatgrid.js', 'src/audio/loopfinder.js', 'src/audio/dsp.js', 'src/selection.js', 'src/audio/pcm.js', 'src/audio/tempo.js', 'src/ai/melspec.js', 'src/ai/chunks.js', 'src/ai/postprocess.js', 'src/ai/gridfit.js', 'src/audio/seam.js', 'src/format.js'],
      thresholds: { lines: 80, functions: 80, branches: 80, statements: 80 },
    },
  },
});
