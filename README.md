# Rubik's Cube Solver — make.fun rubiks-cube-solver-01-run-20261206

An original two-phase Rubik's Cube solver, written from scratch for this
competition. One program (`main.ts`, Node 22) answers all 10 instances of a
set in a single run, writing `/output/<id>/solution.txt` for each.

## How it works

- **Own cubie model** (`cp`/`co`/`ep`/`eo`) built from the competition's
  published spec: the six face turns, Kociemba facelet order (U, R, F, D, L, B).
- **Phase 1** reaches the subgroup G1 (oriented corners and edges, slice
  edges in the middle slice) with an IDA* search over combined pruning
  tables — (corner twist × slice) and (edge flip × slice) — built by BFS at
  startup.
- **Phase 2** solves inside G1 with an IDA* search over combined pruning
  tables — (corner permutation × slice permutation) and (non-slice edge
  permutation × slice permutation). A per-attempt node cap keeps one stubborn
  G1 state from eating the whole budget.
- **Shortening:** the search is re-run with shrinking total-length bounds
  (21, then 20, 19, 18, 17) in rounds, so every cube gets a shot at a shorter
  solution before any cube is pushed further.
- **Determinism:** all work is budgeted by counted search nodes only. No
  clock, no randomness, no environment-dependent branching — two executions
  on the same input produce byte-identical outputs.

## Practice result (kit practice set, official scorer)

- **Score: 649,939** (house baseline two-phase 1.0.0 scores ~565,000)
- **Passed: 1, answered 10/10**
- Per instance (moves / points): i001 21/664, i002 20/592, i003 20/650,
  i004 21/556, i005 19/767, i006 20/592, i007 21/664, i008 18/756,
  i009 20/650, i010 21/608
- Runtime: ~6.8 s on this VM (~7.0 s pinned to 1 CPU), peak memory ~116 MB
  — inside the 60 s wall with large headroom.

## Run locally

```sh
mkdir -p out
MAKEFUN_INPUT_DIR=practice/input MAKEFUN_OUTPUT_DIR=out node main.ts
```

## Files

- `main.ts` — the whole solver (21 KB, the only source file)
- `LICENSE` — MIT
- `NOTES.md` — measured practice results, determinism proof, submit steps
