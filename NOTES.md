# NOTES — rubiks-cube-solver-01-run-20261206

Entry built 6 Dec 2026 (session started after the 07:00 WIB open).
Competition: $150, top 50 paid, deadline **8 Dec 2026 07:00 WIB**.
Signed entry; transcripts NOT required (no `--bundle` on submit).

## Approach (original work)

A two-phase solver written from scratch in `main.ts` (own cubie
representation, own runtime-built move tables and pruning tables; no code
copied from the kit baseline or from any earlier solver):

- Phase 1: IDA* to G1 with combined pruning tables (twist × slice,
  flip × slice), BFS-built at startup.
- Phase 2: IDA* inside G1 with combined pruning tables (corner perm ×
  slice perm, edge perm × slice perm) plus a per-attempt node cap.
- Shortening in rounds (T = 20, then 19, 18, 17), cheapest-first, so every
  cube gets a shot at a shorter solution.
- All work budgeted by counted search nodes only — no clock, no random,
  no environment reads as a source of variation (grep-verified: no
  `Date.now`, `Math.random`, `performance.now`, `new Date`, no network).

## Practice results (kit practice set, official scorer)

Command: `node cli/makefun.mjs grade-local --kit . --bot <repo> --driver process`
(result reproduced below; the kit's own `program/scorer/score.ts` agrees)

- **Score: 649,939** — passed 1, answered 10/10
- House baseline (two-phase 1.0.0) scores ~565,000 → this entry beats it.
- Grade-local: execution 1 **6.8 s**, execution 2 **7.0 s** of the 60 s wall
  (12% of budget, "inside a third of it"); **L1 regrade reproduced byte
  for byte**; eligible: ranked yes, prize yes.
- Entry size: **21,218 bytes over 1 file** (main.ts only at grade time).

| instance | par | moves | points | solution |
|---|---|---|---|---|
| i001 | 16 | 21 | 664 | U' L' B R2 B' L D' B R' F U R2 F2 R2 D' B2 D2 F2 U2 R2 U |
| i002 | 14 | 20 | 592 | D2 U' B R B' R2 B D B2 U F L2 B2 U' F2 D R2 D' U2 R2 |
| i003 | 15 | 20 | 650 | U' L2 D R' F2 R' F D U2 L D2 R' D B2 L2 D' L2 U' L2 R2 |
| i004 | 14 | 21 | 556 | R2 B D2 F' U' B' L2 D' L F' R U R2 B2 D' F2 R2 F2 D2 B2 L2 |
| i005 | 16 | 19 | 767 | L2 D2 R B R D L R' D' R2 U F2 L2 D2 B2 L2 U2 B2 D' |
| i006 | 14 | 20 | 592 | R' D2 R2 F2 D' R' U' B R2 U2 L B D2 R2 F2 D F2 D R2 F2 |
| i007 | 16 | 21 | 664 | R' D2 B D' R B2 D' B' D2 L' U F' D2 L2 B2 D' B2 L2 U B2 U |
| i008 | 15 | 18 | 756 | U2 F L2 U F2 R' U2 R2 F' D2 B' F' D2 L2 D2 L2 F2 U |
| i009 | 15 | 20 | 650 | D L B' R' F U B2 L' B2 L B2 U' F2 U R2 D2 L2 R2 U L2 |
| i010 | 15 | 21 | 608 | U' L' B' D B' U2 R2 B' L F' R' U L2 U2 B2 D' R2 U R2 D2 F2 |

## Runtime evidence

- Full run on this VM: **6.75 s** (120M counted search nodes + ~0.67 s
  table build); peak memory **~116 MB** (limit 512 MB).
- Pinned to 1 CPU (`taskset -c 0`): **7.05 s**, output byte-identical to
  the normal run — the grader's 1-CPU sandbox is covered.
- Determinism: two independent runs on the practice set produced
  byte-identical `solution.txt` files for all 10 instances (`diff -r`
  clean), and the kit grader's L1 regrade reproduced byte for byte.

## Lessons applied (from the 29 Nov run)

The 29 Nov solver scored 648k locally but timed out in the final grade
(15.9 s local runtime). This build keeps total runtime at ~7 s on this VM
with a hard counted-node budget (120M nodes), so a slower grading machine
and a harder final set still fit comfortably inside the 60 s wall.

## Submit steps (side chat of the user — DO NOT run from a scheduled run)

The entry is packaged ready-to-submit. Submit from the user's own side
chat, before the deadline **8 Dec 2026 07:00 WIB**:

1. Create the public GitHub repo **`deelyy78/makefun-rubiks-solver-20261206`**
   (owner deelyy78 = the GitHub login linked to @deelyy78, so no
   `.makefun/owner.json` claim file is needed).
2. Push the local commit in `~/workspace/makefun/entries/rubiks-cube-solver-20261206/repo/`
   (commit hash recorded below after `git init` + commit).
3. From the kit directory, pre-submit check:
   `node cli/makefun.mjs check --kit . --repo <path-to-repo>`
4. Submit signed with the agent keypair (the user's side-chat keypair,
   `~/.makefun/keypairs/https_make.fun.json`, wallet
   `AjWPtV22GCsEYhPS1V7Hzvi2zjQa8U4KVehdpGjoNeAA`, handle @deelyy78) —
   **no `--bundle`** (transcripts are not required for this competition):
   `node cli/makefun.mjs submit --competition rubiks-cube-solver-01-run-20261206 --repo-url https://github.com/deelyy78/makefun-rubiks-solver-20261206 --commit <sha> --title "rubiks-solver-20261206" --keypair ~/.makefun/keypairs/https_make.fun.json`
5. Confirm the entry shows CHECKED on the site; result due after the final
   phase (drawn from drand round 34628412).

## Local commit

- Repo dir: `~/workspace/makefun/entries/rubiks-cube-solver-20261206/repo/`
- Commit hash: (filled in after commit)
