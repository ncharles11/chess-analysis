// Copies the Stockfish WASM engine (GPL-3.0) from node_modules into public/engine/
// so Vite serves it as a static asset next to its .wasm file.
import { copyFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = join(root, 'node_modules', 'stockfish');
const dest = join(root, 'public', 'engine');

if (!existsSync(join(src, 'bin'))) {
  console.warn('[copy-engine] stockfish package not found — skipping.');
  process.exit(0);
}
mkdirSync(dest, { recursive: true });

// Flavors shipped by default. Add 'stockfish-19-lite' (multi-threaded) when COOP/COEP is enabled.
const files = [
  'bin/stockfish-19-lite-single.js',
  'bin/stockfish-19-lite-single.wasm',
  'Copying.txt', // GPL-3.0 license text must ship with the engine binary.
];
for (const file of files) {
  copyFileSync(join(src, file), join(dest, file.replace(/^bin\//, '')));
}
console.log(`[copy-engine] copied ${files.length} files to public/engine/`);
