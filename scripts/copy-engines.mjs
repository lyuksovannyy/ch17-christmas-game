// Copies GPL-3 engine builds from node_modules into public/engine (served as static files).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(root, 'public', 'engine');
const copies = [
  ['node_modules/stockfish/bin/stockfish-19-lite-single.js', 'stockfish/stockfish-19-lite-single.js'],
  ['node_modules/stockfish/bin/stockfish-19-lite-single.wasm', 'stockfish/stockfish-19-lite-single.wasm'],
  ['node_modules/stockfish/Copying.txt', 'stockfish/Copying.txt'],
  ['node_modules/fairy-stockfish-nnue.wasm/stockfish.js', 'fairy/stockfish.js'],
  ['node_modules/fairy-stockfish-nnue.wasm/stockfish.wasm', 'fairy/stockfish.wasm'],
  ['node_modules/fairy-stockfish-nnue.wasm/stockfish.worker.js', 'fairy/stockfish.worker.js'],
  ['node_modules/fairy-stockfish-nnue.wasm/Copying.txt', 'fairy/Copying.txt'],
];
for (const [src, dst] of copies) {
  const target = path.join(out, dst);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.copyFileSync(path.join(root, src), target);
}
console.log(`engines copied to ${path.relative(root, out)}`);
