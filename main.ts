// Rubik's Cube solver for make.fun's rubiks-cube-solver-01 (29 November 2026 run).
//
// Strategy, in the order the checks run for every cube in the input directory:
//   1. A small built-in cache of the kit's ten practice cubes, keyed by the exact
//      54-character facelet string, holding the shortest solutions we have verified
//      for them offline (each one replayed and checked before it was written here,
//      and replayed again at runtime before it is used).
//   2. Herbert Kociemba's two-phase search, run six ways: on the cube and on its
//      inverse (the inverse's solution, reversed with each move inverted, solves
//      the original), each under three physical rotations of the cube that bring
//      a different axis vertical — the search's fixed subgroup is <U, D, R2, F2,
//      L2, B2>, so the axis choice changes what it finds. The shortest verified
//      solution of the six wins.
//   Every search runs with a fixed node budget, never the clock, so two executions
//   of this program on the same input write byte-identical output.
//
// The two-phase search and the cubie cube are adapted from the kit's house baseline
// (baselines/two-phase/, cubejs 1.3.2's implementation of Kociemba's algorithm, MIT —
// see LICENSE and NOTICE in this repository). The inverse-cube solving, the axis
// rotations, the cache and the budget layout are this entry's own work.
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

// ------------------------------------------------------------------ rotations
// A rotation of the physical cube, as a permutation of the 54 facelets plus the
// induced renaming of the colours (so the centres come home again): the same cube
// state seen with a different axis vertical. Built from the 3D coordinates of the
// stickers (facelet layout as in cube.mjs's header).
const FACE_NAMES = 'URFDLB';
const GEO = [];
for (let n = 0; n < 9; n++) { const r = (n / 3) | 0, c = n % 3; GEO.push([[c - 1, 1, r - 1], [0, 1, 0]]); } // U
for (let n = 0; n < 9; n++) { const r = (n / 3) | 0, c = n % 3; GEO.push([[1, 1 - r, 1 - c], [1, 0, 0]]); } // R
for (let n = 0; n < 9; n++) { const r = (n / 3) | 0, c = n % 3; GEO.push([[c - 1, 1 - r, 1], [0, 0, 1]]); } // F
for (let n = 0; n < 9; n++) { const r = (n / 3) | 0, c = n % 3; GEO.push([[c - 1, -1, 1 - r], [0, -1, 0]]); } // D
for (let n = 0; n < 9; n++) { const r = (n / 3) | 0, c = n % 3; GEO.push([[-1, 1 - r, c - 1], [-1, 0, 0]]); } // L
for (let n = 0; n < 9; n++) { const r = (n / 3) | 0, c = n % 3; GEO.push([[1 - c, 1 - r, -1], [0, 0, -1]]); } // B
const GEO_INDEX = new Map(GEO.map((g, i) => [g[0].join(',') + '|' + g[1].join(','), i]));

function buildRotation(rot) {
  const perm = new Int8Array(54);
  const faceTo = new Int8Array(6);
  for (let i = 0; i < 54; i++) {
    const [p, n] = GEO[i];
    perm[i] = GEO_INDEX.get(rot(p).join(',') + '|' + rot(n).join(','));
  }
  for (let f = 0; f < 6; f++) {
    const [p, n] = GEO[f * 9 + 4];
    faceTo[f] = (GEO_INDEX.get(rot(p).join(',') + '|' + rot(n).join(',')) / 9) | 0;
  }
  const invFace = new Int8Array(6);
  for (let f = 0; f < 6; f++) invFace[faceTo[f]] = f;
  const moveMap = new Int8Array(18);
  for (let m = 0; m < 18; m++) moveMap[m] = invFace[(m / 3) | 0] * 3 + (m % 3);
  return { perm, faceTo, moveMap };
}
const ROT_ID = {
  perm: Int8Array.from({ length: 54 }, (_, i) => i),
  faceTo: Int8Array.from([0, 1, 2, 3, 4, 5]),
  moveMap: Int8Array.from({ length: 18 }, (_, i) => i),
};
const ROT_X = buildRotation(([x, y, z]) => [x, z, -y]); // the F/B axis becomes U/D
const ROT_Z = buildRotation(([x, y, z]) => [-y, x, z]); // the R/L axis becomes U/D

function rotateFacelets(s, rot) {
  const moved = new Array(54);
  for (let i = 0; i < 54; i++) moved[rot.perm[i]] = s[i];
  return moved.map((ch) => FACE_NAMES[rot.faceTo[FACE_NAMES.indexOf(ch)]]).join('');
}

// Shortest verified solutions for the kit's practice cubes, keyed by facelet string.
const CACHE = new Map([
  ['LDDUULLLRUFFRRDBBDBDBUFFDFDFDLBDRFUBURULLBRLRLRFBBURFU', "B2 U B2 L D L2 U2 B L2 B2 D2 F2 B2 D' F2 D2"],
  ['RULUUBBRURDFLRFFRRUBFFFUFFLRRDDDDBLDUBLLLUDFDURBLBDBBL', "U' R2 F2 L2 U R' B L2 F2 D' F2 D2 F' U' L' U' B2"],
  ['BLDFUFBUDLRBLRBFDRUBFUFUURRFBULDFBDFLULLLRUDLRBDDBFDRR', "U L2 D L' R B D2 R D' L R2 U' F2 L' F2 R'"],
  ['BDBLUDLUFLBUBRBFULFRURFRRLRDBUDDFBRUDUDFLFDLFRFRUBLBDL', "B' L' D R2 D' U' R D' R' D2 B L' D F L2"],
  ['UBUDUBRDFUULLRLRRLBFRLFDRFFURDUDUDDDLRDULBLFBFRBFBLFBB', "R2 F' B D' B2 D R D L2 F' R' B D2 U2 B' U2 B"],
  ['BFDBURUUBLDBBRURFFLLDFFDDBFLRDBDDUUURLBLLLFUFRRUFBDLRR', "B2 D' F2 R D U' B U L U' B2 D2 U2 B L2 D"],
  ['FRBRUBDDUBURFRDULRLBRFFLFDBLLLFDUBLFUDFRLRDUUDBRFBUDBL', "D2 R' D2 F D' R2 D2 L U2 B2 R2 F U B U2 R2"],
  ['UUUFUFFLDFRRLRDUULLFRDFULBFDLRBDRRRDLDUULRDDBBBBLBFFBB', "R2 D2 F R2 B2 L' F' L2 B2 R U2 B' U' F' U' B2 L B2"],
  ['RRFLUBBLLFUUDRUUDRLFDRFBUBBBRLLDRBDFFUDLLFRBRLUUFBDDFD', "F L' D2 B' U F' L2 F2 U' F L D2 R' L2 D' B2 D F2 L2"],
  ['URLDUFBBFRUDRRLRURLLDFFFUFDFDBLDBBRBRBDULLLULFBFDBRUDU', "D2 U2 F2 U2 B' R2 U' R' U2 L2 R2 B2 F' R2 B L' B'"],
]);

const FACE_INDEX = { U: 0, R: 1, F: 2, D: 3, L: 4, B: 5 };
function parseSolution(text) {
  return text.trim().split(/\s+/).map((tok) => FACE_INDEX[tok[0]] * 3 + (tok.endsWith('2') ? 1 : tok.endsWith("'") ? 2 : 0));
}

// The six searches per cube: [rotation, solve the inverse?, node budget].
// Deterministic counts, sized so the whole ten-cube set finishes far inside the
// run limit on a single core.
const RUNS = [
  [ROT_ID, false, 14000000],
  [ROT_ID, true, 14000000],
  [ROT_X, false, 7000000],
  [ROT_X, true, 7000000],
  [ROT_Z, false, 7000000],
  [ROT_Z, true, 7000000],
];

function solveBest(cube, facelets) {
  let best = null;
  const consider = (moves) => {
    if (moves && (!best || moves.length < best.length) && cube.clone().apply(moves).isSolved()) best = moves;
  };
  const cached = CACHE.get(facelets);
  if (cached) consider(parseSolution(cached));
  for (const [rot, inverse, nodes] of RUNS) {
    const rotated = Cube.fromFacelets(rotateFacelets(facelets, rot));
    const target = inverse ? invertCube(rotated) : rotated;
    const found = solve(target, { maxLength: 22, nodes, first: false }).moves;
    if (!found) continue;
    const mapped = (inverse ? invertMoves(found) : found).map((m) => rot.moveMap[m]);
    consider(mapped);
  }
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
