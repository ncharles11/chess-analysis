// Builds src/infrastructure/opening/data/book.json from TSV files in the lichess
// chess-openings format (columns: eco, name, pgn).
// Data: https://github.com/lichess-org/chess-openings (CC0-1.0), files a.tsv..e.tsv in data/openings/
// (provenance in data/openings/SOURCE.md).
//
//   npm run book:build                                  # data/openings/*.tsv
//   node scripts/build-opening-book.mjs path/a.tsv ...  # explicit files
//
// Every position along each line becomes a book key (EPD, so transpositions count — D11);
// only the final position of a line carries { eco, name }. Two lines naming the SAME
// position differently is a data error and fails the build (the output must not depend
// on file order).
import { readdirSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Chess } from 'chess.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const inputDir = join(root, 'data', 'openings');
const outFile = join(root, 'src', 'infrastructure', 'opening', 'data', 'book.json');

const files =
  process.argv.length > 2
    ? process.argv.slice(2)
    : readdirSync(inputDir)
        .filter((f) => f.endsWith('.tsv'))
        .map((f) => join(inputDir, f));

const epd = (fen) => fen.split(' ').slice(0, 4).join(' ');
/** @type {Record<string, {eco: string, name: string} | null>} */
const book = {};

let lines = 0;
for (const file of files) {
  const [header, ...rows] = readFileSync(file, 'utf8').replace(/\r\n?/g, '\n').trim().split('\n');
  if (header?.split('\t')[0] !== 'eco')
    throw new Error(`${file}: expected header "eco\\tname\\tpgn"`);
  rows.forEach((row, index) => {
    if (row.trim() === '') return;
    const [eco, name, pgn] = row.split('\t');
    if (!eco || !name || !pgn)
      throw new Error(`${file}:${index + 2}: expected 3 tab-separated columns`);
    const chess = new Chess();
    chess.loadPgn(pgn);
    const fens = chess.history({ verbose: true }).map((m) => m.after);
    fens.forEach((fen, i) => {
      const key = epd(fen);
      const isLast = i === fens.length - 1;
      if (isLast) {
        const existing = book[key];
        if (existing && (existing.eco !== eco || existing.name !== name)) {
          throw new Error(
            `${file}:${index + 2}: ${key} already named "${existing.eco} ${existing.name}"`,
          );
        }
        book[key] = { eco, name };
      } else if (!(key in book)) book[key] = null;
    });
    lines += 1;
  });
}

mkdirSync(dirname(outFile), { recursive: true });
writeFileSync(outFile, JSON.stringify(book) + '\n');
console.log(
  `[opening-book] ${Object.keys(book).length} positions from ${lines} lines in ${files.length} file(s) → ${outFile}`,
);
