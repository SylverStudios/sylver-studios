# Pacing lab

Scratch work for measuring what a change to the balance does to the length of the game and to how much choosing matters. Not for merging as it is.

- `variants.ts` has every variant, `setup.ts` applies one before the game is loaded.
- `player.ts` is the game's own simulated player, with more ways to buy. With `buys: "best"` it plays step for step like `src/playtest/player.ts`.
- `bun lab/measure.ts <variant> <seeds> <players> <samples>` measures one. `lab/sweep.sh` runs several, `lab/show.ts` prints the rhythm.
- `words.ts`, `content.ts`, `people.ts`, `dull.ts`, `million.ts` measure one thing each.

The changes in `src` make the simulation about four times as fast with the same result (they remember what has been worked out), and give the variants something to turn: `MORE.adds`, `MORE.crowds` and `SPREAD` in `src/mechanics/works/balance.ts`.
