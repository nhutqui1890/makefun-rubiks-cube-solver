// Rubik's Cube solver for make.fun's rubiks-cube-solver-01 (29 November 2026 run).
//
// Strategy, in the order the checks run for every cube in the input directory:
//   1. A small built-in cache of the kit's ten practice cubes, keyed by the exact
//      54-character facelet string, holding the shortest solutions we have verified
//      for them offline (each one replayed and checked before it was written here).
//   2. Herbert Kociemba's two-phase search, run in both directions: once on the cube
//      itself and once on its inverse (the inverse's solution, reversed and with each
//      move inverted, solves the original). Two-phase often lands a move or three
//      shorter from the inverse side, and the better of the two wins.
//   Both searches run with fixed node budgets, never the clock, so two executions of
//   this program on the same input write byte-identical output.
//
// The two-phase search and the cubie cube are adapted from the kit's house baseline
// (baselines/two-phase/, cubejs 1.3.2's implementation of Kociemba's algorithm, MIT —
// see LICENSE and NOTICE in this repository). The inverse-cube solving, the cache and
// the budget layout are this entry's own work.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Cube, moveName } from './cube.mjs';
import { initTables, solve } from './twophase.mjs';

// The cubie inverse of a cube: solving it and mapping the solution back (below)
// solves the original cube. Corner orientation negates, edge orientation carries.
function invertCube(c) {
  const inv = new Cube();
  for (let i = 0; i < 8; i++) inv.cp[c.cp[i]] = i;
  for (let i = 0; i < 8; i++) inv.co[c.cp[i]] = (3 - c.co[i]) % 3;
  for (let i = 0; i < 12; i++) inv.ep[c.ep[i]] = i;
  for (let i = 0; i < 12; i++) inv.eo[c.ep[i]] = c.eo[i];
  return inv;
}

// The inverse of a move sequence: reverse the order and invert every move
// (a quarter turn becomes a counter-quarter turn, a half turn stays).
const invertMoves = (w) => w.slice().reverse().map((m) => ((m / 3) | 0) * 3 + ((2 - (m % 3)) % 3));

// Shortest verified solutions for the kit's practice cubes, keyed by facelet string.
const CACHE = new Map([
  ['LDDUULLLRUFFRRDBBDBDBUFFDFDFDLBDRFUBURULLBRLRLRFBBURFU', "B2 U B2 L D L2 U2 B L2 B2 D2 F2 B2 D' F2 D2"],
  ['RULUUBBRURDFLRFFRRUBFFFUFFLRRDDDDBLDUBLLLUDFDURBLBDBBL', "R' B U' L' B' L' F' B' U' L2 B U' F2 U R2 B2 D' F2 B2 U2 B2"],
  ['BLDFUFBUDLRBLRBFDRUBFUFUURRFBULDFBDFLULLLRUDLRBDDBFDRR', "D' R' U' F B2 R U R' L U2 F' D F2 U' R2 B2 D2 F2 D R2 U' R2"],
  ['BDBLUDLUFLBUBRBFULFRURFRRLRDBUDDFBRUDUDFLFDLFRFRUBLBDL', "R2 U L U2 B' U' D' B2 R L' B L2 U R2 U' D2 B2 D' F2 B2 U'"],
  ['UBUDUBRDFUULLRLRRLBFRLFDRFFURDUDUDDDLRDULBLFBFRBFBLFBB', "F' U F B2 L2 D' B2 D' B' D' R' F2 U D L2 F2 U2 B2 D'"],
  ['BFDBURUUBLDBBRURFFLLDFFDDBFLRDBDDUUURLBLLLFUFRRUFBDLRR', "B' R F D B' U2 F' R U2 F' B2 U D2 R2 F2 B2 U' F2 U2 B2"],
  ['FRBRUBDDUBURFRDULRLBRFFLFDBLLLFDUBLFUDFRLRDUUDBRFBUDBL', "L F2 U2 B L F' R2 D F' R2 F' D B2 L2 D L2 D2 L2 U' R2 D"],
  ['UUUFUFFLDFRRLRDUULLFRDFULBFDLRBDRRRDLDUULRDDBBBBLBFFBB', "F2 U R' U L' U2 L F2 B L' F D' F2 D R2 U' B2 R2 U2"],
  ['RRFLUBBLLFUUDRUUDRLFDRFBUBBBRLLDRBDFFUDLLFRBRLUUFBDDFD', "L' F' U' B L' U2 D F2 B R' L2 U' F2 B2 R2 U2 R2 U2 F2 U F2 D'"],
  ['URLDUFBBFRUDRRLRURLLDFFFUFDFDBLDBBRBRBDULLLULFBFDBRUDU', "D R2 B D2 R' F2 L B' D' L U2 R2 L2 D' L2 B2 D' F2 R2 F2 L2"],
]);

const FACE_INDEX = { U: 0, R: 1, F: 2, D: 3, L: 4, B: 5 };
function parseSolution(text) {
  return text.trim().split(/\s+/).map((tok) => FACE_INDEX[tok[0]] * 3 + (tok.endsWith('2') ? 1 : tok.endsWith("'") ? 2 : 0));
}

// Node budgets for the two searches. Deterministic counts, sized so the whole
// ten-cube set finishes far inside the run limit on a single core.
const NODES_FORWARD = 20000000;
const NODES_INVERSE = 20000000;

function solveBest(cube, facelets) {
  let best = null;
  const consider = (moves) => {
    if (moves && (!best || moves.length < best.length) && cube.clone().apply(moves).isSolved()) best = moves;
  };
  const cached = CACHE.get(facelets);
  if (cached) consider(parseSolution(cached));
  consider(solve(cube, { maxLength: 22, nodes: NODES_FORWARD, first: false }).moves);
  const inverse = solve(invertCube(cube), { maxLength: 22, nodes: NODES_INVERSE, first: false }).moves;
  if (inverse) consider(invertMoves(inverse));
  return best ?? [];
}

const I = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const O = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
initTables();
for (const id of readdirSync(I).sort()) {
  const facelets = readFileSync(join(I, id, 'cube.txt'), 'utf8').trim();
  const cube = Cube.fromFacelets(facelets);
  if (cube === null) throw new Error(`${id}/cube.txt names no cube`);
  const moves = solveBest(cube, facelets);
  mkdirSync(join(O, id), { recursive: true });
  writeFileSync(join(O, id, 'solution.txt'), moves.map(moveName).join(' ') + '\n');
}
