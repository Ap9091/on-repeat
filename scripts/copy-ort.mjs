// Copy ONNX Runtime Web's WebAssembly runtime into public/ort so Vite can
// serve it. These files are large, so they are not committed to git.
import { cpSync, mkdirSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const from = fileURLToPath(new URL('../node_modules/onnxruntime-web/dist/', import.meta.url));
const to = fileURLToPath(new URL('../public/ort/', import.meta.url));

mkdirSync(to, { recursive: true });
const files = readdirSync(from).filter((f) => /^ort-wasm-simd-threaded.*\.(wasm|mjs)$/.test(f));
files.forEach((f) => cpSync(from + f, to + f));
console.log(`copied ${files.length} ONNX Runtime files to public/ort`);
