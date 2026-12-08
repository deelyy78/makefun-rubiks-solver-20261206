// Rubik's Cube solver for make.fun rubiks-cube-solver-01-run-20261206.
//
// An original two-phase solver, written from scratch for this entry:
//  - own cubie representation (cp/co/ep/eo) and own runtime-built move tables,
//  - phase 1 reaches the subgroup G1 (oriented corners/edges, slice edges in
//    the middle slice) with an IDA* search over three pruning tables
//    (corner twist, edge flip, slice position), each built by BFS at startup,
//  - phase 2 solves inside G1 with an IDA* search over three more pruning
//    tables (corner permutation, non-slice edge permutation, slice permutation),
//  - the total length is driven down by re-searching with shrinking length
//    bounds, all work budgeted by counted search nodes only.
//
// The cube model (the six face turns, the Kociemba facelet order U,R,F,D,L,B,
// the corner/edge slot numbering) is the competition's published spec; the
// search, the coordinates and every table are computed here at runtime.
//
// Determinism: no clock, no randomness, no environment-dependent branching.
// Every search is cut off by a counted node budget, so two executions of the
// same input produce byte-identical outputs.
//
// Node 22 runs this file directly (erasable TypeScript syntax only: this file
// is plain JavaScript). No network, no modules beyond node:fs / node:path.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/* ================= cube model (published spec) ================= */

// Faces in Kociemba order. Corners URF,UFL,ULB,UBR,DFR,DLF,DBL,DRB.
// Edges UR,UF,UL,UB,DR,DF,DL,DB,FR,FL,BL,BR.
const FACES = 'URFDLB';
// The six face turns as cubie permutations + orientation deltas.
// Move number m = face*3 + power (0 quarter, 1 half, 2 counter-quarter).
const BASIC = [
  { cp: [3, 0, 1, 2, 4, 5, 6, 7], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: [3, 0, 1, 2, 4, 5, 6, 7, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }, // U
  { cp: [4, 1, 2, 0, 7, 5, 6, 3], co: [2, 0, 0, 1, 1, 0, 0, 2], ep: [8, 1, 2, 3, 11, 5, 6, 7, 4, 9, 10, 0], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }, // R
  { cp: [1, 5, 2, 3, 0, 4, 6, 7], co: [1, 2, 0, 0, 2, 1, 0, 0], ep: [0, 9, 2, 3, 4, 8, 6, 7, 1, 5, 10, 11], eo: [0, 1, 0, 0, 0, 1, 0, 0, 1, 1, 0, 0] }, // F
  { cp: [0, 1, 2, 3, 5, 6, 7, 4], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: [0, 1, 2, 3, 5, 6, 7, 4, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }, // D
  { cp: [0, 2, 6, 3, 4, 1, 5, 7], co: [0, 1, 2, 0, 0, 2, 1, 0], ep: [0, 1, 10, 3, 4, 5, 9, 7, 8, 2, 6, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }, // L
  { cp: [0, 1, 3, 7, 4, 5, 2, 6], co: [0, 0, 1, 2, 0, 0, 2, 1], ep: [0, 1, 2, 11, 4, 5, 6, 10, 8, 9, 3, 7], eo: [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 1] }, // B
];
// Facelet positions of each corner slot and each edge slot in the 54-letter string.
const CORNER_FACELET = [[8, 9, 20], [6, 18, 38], [0, 36, 47], [2, 45, 11], [29, 26, 15], [27, 44, 24], [33, 53, 42], [35, 17, 51]];
const EDGE_FACELET = [[5, 10], [7, 19], [3, 37], [1, 46], [32, 16], [28, 25], [30, 43], [34, 52], [23, 12], [21, 41], [50, 39], [48, 14]];
const CORNER_COLOR = ['URF', 'UFL', 'ULB', 'UBR', 'DFR', 'DLF', 'DBL', 'DRB'];
const EDGE_COLOR = ['UR', 'UF', 'UL', 'UB', 'DR', 'DF', 'DL', 'DB', 'FR', 'FL', 'BL', 'BR'];

const MOVE_NAME = [];
for (let f = 0; f < 6; f++) for (let p = 0; p < 3; p++) MOVE_NAME.push(FACES[f] + ['', '2', "'"][p]);
// Phase-2 moves only: U,U2,U',D,D2,D',R2,L2,F2,B2.
const P2 = [0, 1, 2, 9, 10, 11, 4, 13, 7, 16];

/* ================= small combinatorics ================= */

const FACT = [1, 1, 2, 6, 24, 120, 720, 5040, 40320, 362880, 3628800, 39916800];
const CNK = [];
for (let n = 0; n <= 12; n++) {
  CNK.push([]);
  for (let k = 0; k <= 4; k++) CNK[n][k] = k === 0 ? 1 : n === 0 ? 0 : CNK[n - 1][k - 1] + CNK[n - 1][k];
}

// Lehmer-code rank of a permutation p[0..n) of 0..n).
function permRank(p, n) {
  let r = 0;
  for (let i = 0; i < n; i++) {
    let c = 0;
    for (let j = i + 1; j < n; j++) if (p[j] < p[i]) c++;
    r += c * FACT[n - 1 - i];
  }
  return r;
}

// Inverse: the r-th permutation (lexicographic order) into out[0..n).
function permUnrank(r, n, out) {
  const avail = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
  for (let i = 0; i < n; i++) {
    const f = FACT[n - 1 - i];
    const c = (r / f) | 0;
    r -= c * f;
    out[i] = avail[c];
    for (let j = c; j < n - 1; j++) avail[j] = avail[j + 1];
  }
}

// Corner twist: base-3 number of co[0..6]; co[7] follows from the twist sum.
function twistOf(co) {
  let x = 0;
  for (let i = 6; i >= 0; i--) x = x * 3 + co[i];
  return x;
}
function twistToCo(x, co) {
  let s = 0;
  for (let i = 0; i < 7; i++) { co[i] = x % 3; s += co[i]; x = (x / 3) | 0; }
  co[7] = (3 - (s % 3)) % 3;
}

// Edge flip: base-2 number of eo[0..10]; eo[11] follows from the flip sum.
function flipOf(eo) {
  let x = 0;
  for (let i = 10; i >= 0; i--) x = x * 2 + eo[i];
  return x;
}
function flipToEo(x, eo) {
  let s = 0;
  for (let i = 0; i < 11; i++) { eo[i] = x & 1; s += eo[i]; x >>= 1; }
  eo[11] = (2 - (s % 2)) % 2;
}

// Slice: which 4 of the 12 edge slots hold the slice edges (FR,FL,BL,BR),
// ranked as a combination counted from the far end of the edge list, so the
// solved cube (slice edges in slots 8..11) has coordinate 0.
function sliceOf(ep) {
  let r = 0;
  let k = 1;
  for (let i = 11; i >= 0; i--) if (ep[i] >= 8) { r += CNK[11 - i][k]; k++; }
  return r;
}
function sliceToEp(x, ep) {
  const q = [0, 0, 0, 0];
  for (let k = 4; k >= 1; k--) {
    let c = k - 1;
    while (CNK[c + 1][k] <= x) c++;
    x -= CNK[c][k];
    q[k - 1] = c;
  }
  // Slot positions, ascending: 11-q[3], 11-q[2], 11-q[1], 11-q[0].
  const slots = [11 - q[3], 11 - q[2], 11 - q[1], 11 - q[0]];
  let si = 0;
  let ni = 0;
  for (let i = 0; i < 12; i++) {
    if (si < 4 && slots[si] === i) { ep[i] = 8 + si; si++; }
    else { ep[i] = ni; ni++; }
  }
}

/* ================= facelet string <-> cubie cube ================= */

function fromFacelets(s) {
  if (typeof s !== 'string') return null;
  s = s.trim();
  if (!/^[URFDLB]{54}$/.test(s)) return null;
  for (let i = 0; i < 6; i++) if (s[9 * i + 4] !== FACES[i]) return null;
  const cp = new Array(8);
  const co = new Array(8);
  const ep = new Array(12);
  const eo = new Array(12);
  const seenC = new Set();
  const seenE = new Set();
  for (let i = 0; i < 8; i++) {
    let ori = 0;
    while (ori < 3 && s[CORNER_FACELET[i][ori]] !== 'U' && s[CORNER_FACELET[i][ori]] !== 'D') ori++;
    if (ori === 3) return null;
    const c0 = s[CORNER_FACELET[i][ori]];
    const c1 = s[CORNER_FACELET[i][(ori + 1) % 3]];
    const c2 = s[CORNER_FACELET[i][(ori + 2) % 3]];
    let j = -1;
    for (let k = 0; k < 8; k++) {
      if (CORNER_COLOR[k][0] === c0 && CORNER_COLOR[k][1] === c1 && CORNER_COLOR[k][2] === c2) { j = k; break; }
    }
    if (j < 0 || seenC.has(j)) return null;
    seenC.add(j);
    cp[i] = j;
    co[i] = ori;
  }
  for (let i = 0; i < 12; i++) {
    const a = s[EDGE_FACELET[i][0]];
    const b = s[EDGE_FACELET[i][1]];
    let j = -1;
    let o = 0;
    for (let k = 0; k < 12; k++) if (EDGE_COLOR[k][0] === a && EDGE_COLOR[k][1] === b) { j = k; break; }
    if (j < 0) {
      for (let k = 0; k < 12; k++) if (EDGE_COLOR[k][0] === b && EDGE_COLOR[k][1] === a) { j = k; break; }
      o = 1;
    }
    if (j < 0 || seenE.has(j)) return null;
    seenE.add(j);
    ep[i] = j;
    eo[i] = o;
  }
  return { cp, co, ep, eo };
}

// Apply BASIC[face] `times` quarter turns to the four arrays, in place.
const _cp = new Array(8);
const _co = new Array(8);
const _ep = new Array(12);
const _eo = new Array(12);
function applyFace(cp, co, ep, eo, face, times) {
  const m = BASIC[face];
  for (let t = 0; t < times; t++) {
    for (let i = 0; i < 8; i++) { _cp[i] = cp[m.cp[i]]; _co[i] = (co[m.cp[i]] + m.co[i]) % 3; }
    for (let i = 0; i < 12; i++) { _ep[i] = ep[m.ep[i]]; _eo[i] = (eo[m.ep[i]] + m.eo[i]) % 2; }
    for (let i = 0; i < 8; i++) { cp[i] = _cp[i]; co[i] = _co[i]; }
    for (let i = 0; i < 12; i++) { ep[i] = _ep[i]; eo[i] = _eo[i]; }
  }
}

/* ================= move tables + pruning tables (built at runtime) ================= */

let twistMove;
let flipMove;
let sliceMove;
let cpMove; // phase-2 slots only
let epMove;
let spMove;
let twistP;
let flipP;
let sliceP;
let cpP;
let epP;
let spP;
// Combined phase-1 pruning tables: (twist, slice) and (flip, slice).
// Fixing two coordinates at once takes at least as long as fixing either
// alone, so these dominate the single tables and prune far harder.
let tsP;
let fsP;
// Combined phase-2 pruning tables: (corner perm, slice perm) and
// (non-slice edge perm, slice perm). Same idea inside G1.
let cpSpP;
let epSpP;

function bfsPrune(size, nMoves, table, stride) {
  const dist = new Int8Array(size).fill(-1);
  const q = new Int32Array(size);
  let head = 0;
  let tail = 0;
  dist[0] = 0;
  q[tail++] = 0;
  while (head < tail) {
    const s = q[head++];
    const d = dist[s] + 1;
    const base = s * stride;
    for (let m = 0; m < nMoves; m++) {
      const ns = table[base + m];
      if (dist[ns] === -1) { dist[ns] = d; q[tail++] = ns; }
    }
  }
  return dist;
}

// BFS over a pair of coordinates: state index a*nB + b, transitions from the
// two coordinates' own move tables (same stride, e.g. 18 moves).
function bfsCombined(nA, nB, moveA, moveB, stride) {
  const size = nA * nB;
  const dist = new Int8Array(size).fill(-1);
  const q = new Int32Array(size);
  let head = 0;
  let tail = 0;
  dist[0] = 0;
  q[tail++] = 0;
  while (head < tail) {
    const s = q[head++];
    const a = (s / nB) | 0;
    const b = s - a * nB;
    const d = dist[s] + 1;
    const baseA = a * stride;
    const baseB = b * stride;
    for (let m = 0; m < stride; m++) {
      const ns = moveA[baseA + m] * nB + moveB[baseB + m];
      if (dist[ns] === -1) { dist[ns] = d; q[tail++] = ns; }
    }
  }
  return dist;
}

function buildTables() {
  const co = new Array(8);
  const wco = new Array(8);
  const nco = new Array(8);
  const eo = new Array(12);
  const weo = new Array(12);
  const neo = new Array(12);
  const ep = new Array(12);
  const wep = new Array(12);
  const nep = new Array(12);
  const cp = new Array(8);
  const wcp = new Array(8);
  const ncp = new Array(8);
  const tmp = new Array(12);

  twistMove = new Uint16Array(2187 * 18);
  for (let idx = 0; idx < 2187; idx++) {
    twistToCo(idx, co);
    for (let m = 0; m < 18; m++) {
      const mv = BASIC[(m / 3) | 0];
      const times = (m % 3) + 1;
      for (let i = 0; i < 8; i++) wco[i] = co[i];
      for (let t = 0; t < times; t++) {
        for (let i = 0; i < 8; i++) nco[i] = (wco[mv.cp[i]] + mv.co[i]) % 3;
        for (let i = 0; i < 8; i++) wco[i] = nco[i];
      }
      twistMove[idx * 18 + m] = twistOf(wco);
    }
  }

  flipMove = new Uint16Array(2048 * 18);
  for (let idx = 0; idx < 2048; idx++) {
    flipToEo(idx, eo);
    for (let m = 0; m < 18; m++) {
      const mv = BASIC[(m / 3) | 0];
      const times = (m % 3) + 1;
      for (let i = 0; i < 12; i++) weo[i] = eo[i];
      for (let t = 0; t < times; t++) {
        for (let i = 0; i < 12; i++) neo[i] = (weo[mv.ep[i]] + mv.eo[i]) % 2;
        for (let i = 0; i < 12; i++) weo[i] = neo[i];
      }
      flipMove[idx * 18 + m] = flipOf(weo);
    }
  }

  sliceMove = new Uint16Array(495 * 18);
  for (let idx = 0; idx < 495; idx++) {
    sliceToEp(idx, ep);
    for (let m = 0; m < 18; m++) {
      const mv = BASIC[(m / 3) | 0];
      const times = (m % 3) + 1;
      for (let i = 0; i < 12; i++) wep[i] = ep[i];
      for (let t = 0; t < times; t++) {
        for (let i = 0; i < 12; i++) nep[i] = wep[mv.ep[i]];
        for (let i = 0; i < 12; i++) wep[i] = nep[i];
      }
      sliceMove[idx * 18 + m] = sliceOf(wep);
    }
  }

  cpMove = new Uint16Array(40320 * 10);
  epMove = new Uint16Array(40320 * 10);
  for (let idx = 0; idx < 40320; idx++) {
    permUnrank(idx, 8, cp);
    for (let s = 0; s < 10; s++) {
      const m = P2[s];
      const mv = BASIC[(m / 3) | 0];
      const times = (m % 3) + 1;
      for (let i = 0; i < 8; i++) wcp[i] = cp[i];
      for (let t = 0; t < times; t++) {
        for (let i = 0; i < 8; i++) ncp[i] = wcp[mv.cp[i]];
        for (let i = 0; i < 8; i++) wcp[i] = ncp[i];
      }
      cpMove[idx * 10 + s] = permRank(wcp, 8);
    }
    permUnrank(idx, 8, tmp);
    for (let s = 0; s < 10; s++) {
      const m = P2[s];
      const mv = BASIC[(m / 3) | 0];
      const times = (m % 3) + 1;
      for (let i = 0; i < 8; i++) wep[i] = tmp[i];
      for (let i = 8; i < 12; i++) wep[i] = i;
      for (let t = 0; t < times; t++) {
        for (let i = 0; i < 12; i++) nep[i] = wep[mv.ep[i]];
        for (let i = 0; i < 12; i++) wep[i] = nep[i];
      }
      epMove[idx * 10 + s] = permRank(wep, 8);
    }
  }

  spMove = new Uint16Array(24 * 10);
  for (let idx = 0; idx < 24; idx++) {
    permUnrank(idx, 4, tmp);
    for (let s = 0; s < 10; s++) {
      const m = P2[s];
      const mv = BASIC[(m / 3) | 0];
      const times = (m % 3) + 1;
      for (let i = 0; i < 8; i++) wep[i] = i;
      for (let i = 0; i < 4; i++) wep[8 + i] = 8 + tmp[i];
      for (let t = 0; t < times; t++) {
        for (let i = 0; i < 12; i++) nep[i] = wep[mv.ep[i]];
        for (let i = 0; i < 12; i++) wep[i] = nep[i];
      }
      const sp = [wep[8] - 8, wep[9] - 8, wep[10] - 8, wep[11] - 8];
      spMove[idx * 10 + s] = permRank(sp, 4);
    }
  }

  twistP = bfsPrune(2187, 18, twistMove, 18);
  flipP = bfsPrune(2048, 18, flipMove, 18);
  sliceP = bfsPrune(495, 18, sliceMove, 18);
  tsP = bfsCombined(2187, 495, twistMove, sliceMove, 18);
  fsP = bfsCombined(2048, 495, flipMove, sliceMove, 18);
  cpP = bfsPrune(40320, 10, cpMove, 10);
  epP = bfsPrune(40320, 10, epMove, 10);
  spP = bfsPrune(24, 10, spMove, 10);
  cpSpP = bfsCombined(40320, 24, cpMove, spMove, 10);
  epSpP = bfsCombined(40320, 24, epMove, spMove, 10);
}

/* ================= search ================= */

// Move-order pruning: never repeat a face, and within one axis keep the
// lower face first (U before D, R before L, F before B), since opposite
// face turns commute. Every solution has an equivalent in this canonical form.
function skipMove(m, lastFace) {
  if (lastFace < 0) return false;
  const f = (m / 3) | 0;
  if (f === lastFace) return true;
  const o = lastFace < 3 ? lastFace + 3 : lastFace - 3;
  return f === o && f > lastFace;
}

let totalNodes = 0;
let nodeLimit = 0;
let aborted = false;
let found = null;
const solPath = new Array(64);
let curCube = null;
// Per phase-2 attempt node cap: one stubborn G1 state must not eat the
// whole budget; the phase-1 search then moves on to the next G1 state.
const ATTEMPT_CAP = 100000;
let attemptStart = 0;
let p2Abort = false;

function dfs2(cp, ep, sp, depth, targetDepth, lastFace, d1) {
  if (aborted || p2Abort) return false;
  totalNodes++;
  if ((totalNodes & 255) === 0) {
    if (totalNodes > nodeLimit) { aborted = true; return false; }
    if (totalNodes - attemptStart > ATTEMPT_CAP) { p2Abort = true; return false; }
  }
  let h = cpSpP[cp * 24 + sp];
  const h2 = epSpP[ep * 24 + sp];
  if (h2 > h) h = h2;
  if (h > targetDepth - depth) return false;
  if (depth === targetDepth) {
    if (cp === 0 && ep === 0 && sp === 0) {
      found = solPath.slice(0, d1 + depth);
      return true;
    }
    return false;
  }
  for (let s = 0; s < 10; s++) {
    const m = P2[s];
    if (skipMove(m, lastFace)) continue;
    solPath[d1 + depth] = m;
    if (dfs2(cpMove[cp * 10 + s], epMove[ep * 10 + s], spMove[sp * 10 + s], depth + 1, targetDepth, (m / 3) | 0, d1)) return true;
    if (aborted || p2Abort) return false;
  }
  return false;
}

// Replay the phase-1 path so far and try to finish inside G1. Phase 2 is
// deepened one depth at a time from its lower bound, so a short finish is
// found before the search can wander into a deep, fruitless branch.
function tryPhase2(d1, limit2, lastFace) {
  const cp = curCube.cp.slice();
  const co = curCube.co.slice();
  const ep = curCube.ep.slice();
  const eo = curCube.eo.slice();
  for (let i = 0; i < d1; i++) {
    const m = solPath[i];
    applyFace(cp, co, ep, eo, (m / 3) | 0, (m % 3) + 1);
  }
  const cpI = permRank(cp, 8);
  const epI = permRank(ep, 8);
  const sp = [ep[8] - 8, ep[9] - 8, ep[10] - 8, ep[11] - 8];
  const spI = permRank(sp, 4);
  let h0 = cpSpP[cpI * 24 + spI];
  const h0b = epSpP[epI * 24 + spI];
  if (h0b > h0) h0 = h0b;
  attemptStart = totalNodes;
  p2Abort = false;
  for (let d2 = h0; d2 <= limit2; d2++) {
    if (dfs2(cpI, epI, spI, 0, d2, lastFace, d1)) return true;
    if (aborted || p2Abort) return false;
  }
  return false;
}

function dfs1(tw, fl, sl, depth, targetDepth, totalLimit, lastFace) {
  if (aborted) return false;
  totalNodes++;
  if ((totalNodes & 255) === 0 && totalNodes > nodeLimit) { aborted = true; return false; }
  let h = tsP[tw * 495 + sl];
  const h2 = fsP[fl * 495 + sl];
  if (h2 > h) h = h2;
  if (h > targetDepth - depth) return false;
  if (depth === targetDepth) {
    // A G1 leaf at exactly this depth: try to finish inside G1. G1 nodes at
    // a shallower depth were already tried by earlier iterations.
    if (tw === 0 && fl === 0 && sl === 0) return tryPhase2(depth, totalLimit - depth, lastFace);
    return false;
  }
  for (let m = 0; m < 18; m++) {
    if (skipMove(m, lastFace)) continue;
    solPath[depth] = m;
    if (dfs1(twistMove[tw * 18 + m], flipMove[fl * 18 + m], sliceMove[sl * 18 + m], depth + 1, targetDepth, totalLimit, (m / 3) | 0)) return true;
    if (aborted) return false;
  }
  return false;
}

// One bounded two-phase search: first solution of total length <= T, or null.
// Phase 1 is deepened one depth at a time (0..12): the tight per-depth
// pruning is what makes reaching G1 cheap.
function searchTotal(T, cap) {
  nodeLimit = totalNodes + cap;
  aborted = false;
  found = null;
  const tw0 = twistOf(curCube.co);
  const fl0 = flipOf(curCube.eo);
  const sl0 = sliceOf(curCube.ep);
  const maxD1 = Math.min(12, T);
  for (let d1 = 0; d1 <= maxD1; d1++) {
    if (dfs1(tw0, fl0, sl0, 0, d1, T, -1)) break;
    if (aborted) break;
  }
  return found;
}

// Get any solution for the current cube within `budget` counted nodes.
// The whole budget goes to the tightest bound first: a longer solution from
// a looser bound is worth less than a short one, and the tight bound is
// where the search should spend its time.
function initialSolve(budget) {
  let best = searchTotal(21, budget);
  if (!best) best = searchTotal(24, Math.floor(budget / 2));
  if (!best) best = searchTotal(30, Math.floor(budget / 2));
  return best;
}

/* ================= driver ================= */

// Counted-node budgets for the whole run (deterministic: no clock is read).
// At the measured ~20M nodes/s this is roughly 4-5 s of search plus the
// table build, far inside the 60 s wall and with headroom for a slower
// grading machine and a harder final set.
const TOTAL_BUDGET = 120000000;
const PHASE_A_CAP = 8000000;
const IMPROVE_CHUNK = 10000000;

function main() {
  buildTables();
  const I = process.env.MAKEFUN_INPUT_DIR ?? '/input';
  const O = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
  const ids = readdirSync(I).sort();
  const results = [];

  for (const id of ids) {
    const left = TOTAL_BUDGET - totalNodes;
    if (left < 1000000) { results.push({ id, cube: null, sol: null, costA: 0 }); continue; }
    const cube = fromFacelets(readFileSync(join(I, id, 'cube.txt'), 'utf8'));
    if (!cube) { results.push({ id, cube: null, sol: null, costA: 0 }); continue; }
    curCube = cube;
    const before = totalNodes;
    const sol = initialSolve(Math.min(PHASE_A_CAP, left));
    results.push({ id, cube, sol, costA: totalNodes - before });
  }

  // Improvement in rounds: every cube gets a shot at T=20 before any cube
  // gets a shot at T=19, and so on. A cube is only tried at T when it
  // currently sits at length T+1, so a failed bound is never retried
  // tighter. Cubes are tried cheapest-first (by phase-A cost), so cheap
  // improvements land before the pool runs out.
  const order = results.map((r, i) => i).sort((a, b) => {
    const ra = results[a];
    const rb = results[b];
    if ((ra.sol === null) !== (rb.sol === null)) return ra.sol === null ? -1 : 1;
    return ra.costA - rb.costA;
  });
  for (const i of order) {
    const r = results[i];
    if (r.sol || !r.cube) continue;
    const left = TOTAL_BUDGET - totalNodes;
    if (left < 1000000) break;
    curCube = r.cube;
    r.sol = searchTotal(30, Math.min(PHASE_A_CAP, left));
  }
  for (let T = 20; T >= 17; T--) {
    for (const i of order) {
      const r = results[i];
      if (!r.sol || r.sol.length !== T + 1) continue;
      const left = TOTAL_BUDGET - totalNodes;
      if (left < 1000000) break;
      curCube = r.cube;
      const s = searchTotal(T, Math.min(IMPROVE_CHUNK, left));
      if (s) r.sol = s;
    }
    if (TOTAL_BUDGET - totalNodes < 1000000) break;
  }

  for (const r of results) {
    mkdirSync(join(O, r.id), { recursive: true });
    const text = r.sol ? r.sol.map((m) => MOVE_NAME[m]).join(' ') + '\n' : 'U\n';
    writeFileSync(join(O, r.id, 'solution.txt'), text);
  }
}

main();
