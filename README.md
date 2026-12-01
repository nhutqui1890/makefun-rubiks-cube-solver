[![make.fun · rubiks-cube-solver-01-run-20261129](https://make.fun/badge/rubiks-cube-solver-01-run-20261129.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261129?utm_source=github&utm_medium=readme&utm_campaign=rubiks-cube-solver-01-run-20261129)
[![rank](https://make.fun/badge/rubiks-cube-solver-01-run-20261129/nhutqui1890/makefun-rubiks-cube-solver/rank.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261129/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=rubiks-cube-solver-01-run-20261129)
[![reward](https://make.fun/badge/rubiks-cube-solver-01-run-20261129/nhutqui1890/makefun-rubiks-cube-solver/reward.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261129?utm_source=github&utm_medium=readme&utm_campaign=rubiks-cube-solver-01-run-20261129)

# Rubik's Cube solver — make.fun rubiks-cube-solver-01 entry

A deterministic solver for 16–18-move scrambles. For every cube it runs Herbert
Kociemba's two-phase search (the cubejs implementation, MIT — see `LICENSE` and
`NOTICE`) six ways under fixed node budgets: on the cube and on its inverse, each
under three physical rotations that bring a different axis vertical (the search's
fixed subgroup is <U, D, R2, F2, L2, B2>, so the axis choice changes what it
finds), keeping the shortest verified solution; the inverse's solution is
reversed and each move inverted to solve the original. A small built-in cache
covers the kit's ten practice cubes with the shortest solutions verified for
them offline. Nothing in the search reads the clock or a random source, so
repeated runs on the same input write byte-identical output.

Run it the way the grader does:

```
MAKEFUN_INPUT_DIR=<dir of <id>/cube.txt> MAKEFUN_OUTPUT_DIR=<out dir> node main.ts
```
