// Records real Stockfish evaluations for every position of a PGN game into a JSON fixture
// that tests replay through FakeEngine (deterministic, worker-free plausibility tests).
//
//   npm run fixture:record                       # regenerates the Opera Game fixture (defaults below)
//   node scripts/record-fixture.mjs --pgn tests/fixtures/games/x.pgn --depth 18 --out tests/fixtures/evaluations/x.json
//
// Options (all optional): --pgn <path>  --out <path>  --depth <n>  --multipv <n>  --flavor <lite-single|lite|single|full>
//
// The search protocol mirrors StockfishWorkerEngine exactly: one fresh engine, `uci` / `isready`,
// then for each of the N + 1 positions IN GAME ORDER (no `ucinewgame`, the hash carries over like in
// the app): `setoption name MultiPV value M`, `position fen …`, `go depth D`. Lines are parsed and
// collected by the SAME modules the adapter uses (uciParser.ts, searchCollector.ts, imported through
// Node's TypeScript type stripping, Node >= 24). Checkmate / stalemate positions are not searched.
//
// Output: { "meta": { engine, package, flavor, depth, multiPv, game, positions, recordedAt, ... },
//           "evaluations": PositionEvaluation[] }
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { Chess } from 'chess.js';
import { parseBestMove, parseInfoLine } from '../src/infrastructure/engine/uciParser.ts';
import { SearchCollector } from '../src/infrastructure/engine/searchCollector.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);

const DEFAULTS = {
  pgn: 'tests/fixtures/games/opera-game.pgn',
  out: 'tests/fixtures/evaluations/opera-game.sf19-lite.d16.json',
  depth: '16',
  multipv: '2',
  flavor: 'lite-single',
};
const FLAVORS = new Set(['lite-single', 'lite', 'single', 'full']);
const HANDSHAKE_TIMEOUT_MS = 60_000;

const { values } = parseArgs({
  options: {
    pgn: { type: 'string', default: DEFAULTS.pgn },
    out: { type: 'string', default: DEFAULTS.out },
    depth: { type: 'string', default: DEFAULTS.depth },
    multipv: { type: 'string', default: DEFAULTS.multipv },
    flavor: { type: 'string', default: DEFAULTS.flavor },
  },
});

const depth = Number.parseInt(values.depth, 10);
const multiPv = Number.parseInt(values.multipv, 10);
if (!Number.isInteger(depth) || depth < 1 || depth > 40)
  fail('--depth must be an integer in 1..40');
if (!Number.isInteger(multiPv) || multiPv < 2) fail('--multipv must be an integer >= 2 (§3.7)');
if (!FLAVORS.has(values.flavor)) fail(`--flavor must be one of ${[...FLAVORS].join(', ')}`);

function fail(message) {
  console.error(`[record-fixture] ${message}`);
  process.exit(1);
}

/** Replays the PGN with chess.js and returns the N + 1 positions (initial + after each ply). */
function gamePositions(pgnPath) {
  const chess = new Chess();
  chess.loadPgn(readFileSync(join(root, pgnPath), 'utf8'));
  const history = chess.history({ verbose: true });
  const initial = history[0]?.before ?? chess.fen();
  return [initial, ...history.map((m) => m.after)];
}

/** Same rule as domain `terminalState`: checkmate / stalemate are scored without a search. */
function terminalState(fen) {
  const chess = new Chess(fen);
  if (chess.isCheckmate()) return 'checkmate';
  if (chess.isStalemate()) return 'stalemate';
  return null;
}

/** Thin line-oriented wrapper over the stockfish npm engine, in Node. */
function startEngine(flavor) {
  let listener = () => undefined;
  const engine = require('stockfish')(flavor, (line) => listener(String(line)));
  const waitFor = (command, predicate, timeoutMs) =>
    new Promise((resolve, reject) => {
      const timer = timeoutMs
        ? setTimeout(
            () => reject(new Error(`no reply to "${command}" within ${timeoutMs} ms`)),
            timeoutMs,
          )
        : undefined;
      const seen = [];
      listener = (line) => {
        seen.push(line);
        if (predicate(line)) {
          clearTimeout(timer);
          resolve(seen);
        }
      };
      engine.processCommand(command);
    });
  return { engine, waitFor, setListener: (fn) => (listener = fn) };
}

async function main() {
  const fens = gamePositions(values.pgn);
  const { engine, waitFor, setListener } = startEngine(values.flavor);

  const uciLines = await waitFor('uci', (l) => l.trim() === 'uciok', HANDSHAKE_TIMEOUT_MS);
  const engineName =
    uciLines.find((l) => l.startsWith('id name '))?.slice('id name '.length) ?? 'Stockfish';
  await waitFor('isready', (l) => l.trim() === 'readyok', HANDSHAKE_TIMEOUT_MS);

  const evaluations = [];
  const startedAt = Date.now();
  for (const [index, fen] of fens.entries()) {
    const terminal = terminalState(fen);
    if (terminal !== null) {
      evaluations.push({ fen, depth: 0, lines: [], terminal });
      continue;
    }
    const legalMoves = new Chess(fen).moves().length;
    const collector = new SearchCollector(Math.min(multiPv, legalMoves));
    const bestmove = await new Promise((resolve) => {
      setListener((line) => {
        const info = parseInfoLine(line);
        if (info) collector.add(info);
        else if (line.startsWith('bestmove')) resolve(parseBestMove(line));
      });
      engine.processCommand(`setoption name MultiPV value ${multiPv}`);
      engine.processCommand(`position fen ${fen}`);
      engine.processCommand(`go depth ${depth}`);
    });
    const lines = collector.result();
    if (lines.length === 0) fail(`no scored line for ${fen} (bestmove ${bestmove ?? 'none'})`);
    evaluations.push({ fen, depth: lines[0].depth, lines, terminal: null });
    process.stdout.write(`\r[record-fixture] position ${index + 1}/${fens.length}`);
  }
  process.stdout.write('\n');
  engine.terminate?.();

  const { version } = require('stockfish/package.json');
  const fixture = {
    meta: {
      engine: engineName,
      package: `stockfish@${version}`,
      flavor: values.flavor,
      depth,
      multiPv,
      game: relative(join(root, 'tests', 'fixtures'), join(root, values.pgn)),
      positions: evaluations.length,
      hash: 'one engine instance, positions searched in game order, no ucinewgame (as in the app)',
      recordedAt: new Date().toISOString(),
      recordedWith: 'scripts/record-fixture.mjs',
    },
    evaluations,
  };
  writeFileSync(join(root, values.out), JSON.stringify(fixture, null, 2) + '\n');
  const seconds = ((Date.now() - startedAt) / 1000).toFixed(1);
  console.log(`[record-fixture] ${evaluations.length} positions in ${seconds} s → ${values.out}`);
  process.exit(0);
}

main().catch((error) => fail(error instanceof Error ? error.message : String(error)));
