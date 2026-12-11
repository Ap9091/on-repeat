import { defineConfig } from 'vite';

export default defineConfig({
  // ONNX Runtime loads its own WebAssembly files at runtime; don't pre-bundle it.
  optimizeDeps: { exclude: ['onnxruntime-web'] },
  worker: { format: 'es' },
});
