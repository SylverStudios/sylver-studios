# Tools for working on the game

Two commands, run from this game's folder (`games/tmm-2`) after `pnpm install`. Both have `--help`. What they make goes into `tools/out`, which git leaves out.

- `pnpm pictures` takes pictures of named moments of the game, and compares two versions of it.
- `pnpm simulate` plays whole games by simulation, and prints how long they take and how they feel.

## Pictures

```sh
pnpm pictures finale crony-turned --against main
```

This builds the game as it is in this folder and as it is on main, brings both to the same two moments at four sizes, and writes a sheet for each scene that differs: before, after, and every changed pixel in red. It also prints how many pixels that is and where. Without `--against` it makes one sheet for each scene. `pnpm pictures --list` says what scenes there are, and `--crop shop --zoom 4` looks closely at one part.

**When to use something else.** For one look at one place, open the game in a browser and take a screenshot, or record the screen if it is about movement. This command adds the staged games, the same frame every time, the check that a scene shows what it claims, all sizes at once, and before and after.

It needs Chromium, by the name `chromium` or by `CHROMIUM_BIN`. A picture takes about five seconds. Expect a quarter of an hour for every scene at every size, so name the scenes you need.

### Adding a scene

A scene is a few lines in `pictures/scenes.ts`: what there is to see, the save it starts from, the steps to its moment, and how to tell that it got there.

```ts
"in-the-red": {
  about: "He owes money",
  save: halfway("casinos", { cash: -4e8 }),
  shows: ({ state }) => state.cash < 0,
},
```

- `halfway(era, changes)` is a good player's game halfway through an era, with nothing about to happen. `bought("taj-mahal")` is everything up to that thing.
- `steps` gets a `Game` (`pictures/game.ts`) with `press`, `tap`, `play(seconds)`, `until` and the like. Time passes only in `play`. Without steps, the opening card is put away and two seconds go by.
- `shows` gets what the game says about itself. A scene that does not get there fails by name, and says what came up instead.
- `pnpm pictures <name> --check` only sees whether it comes up. Then look at the sheet, at every size.

The browser tests bring up every scene once, so one that no longer works fails there. When the balance has changed so much that the saves look out of date, `pnpm pictures --play-saves` plays them again.

### Why the same scene is always the same picture

`pictures/stopwatch.ts` runs in the page before the game does. It holds the clock, the dice and the sound, and lets no frame pass before everything that was asked for has arrived. So a pixel that differs between two builds is a change in the game. It also draws only the frame that is wanted, because without a graphics card nearly all the time goes into drawing.

## Simulated games

```sh
echo '{ "mechanics/works/balance.ts": { "PLAYED": { "casinos": { "payback": "x2" } } } }' > slower.json
pnpm simulate --numbers slower.json --players good,thinks,grabs --seeds 4
```

This plays four games for each of three players with today's numbers and four with buildings in Casinos that take twice as long to pay for themselves. No file of the game changes. It prints the same tables for both, and then the difference:

- minutes for each era and for the whole game, with the longest wait for anything to do
- purchases a minute
- seconds until he can pay for the next thing
- the price of a purchase in seconds of income
- what it is worth to think, to give raises and to take people back, seed against seed

Every mean has the spread between seeds beside it. A difference smaller than that is luck, so use more seeds. `tools/out/simulate.json` has every figure of every game.

`--help` lists the players and what a file of changed numbers may hold. A new player is a line in `simulate/roster.ts` and one in `simulate/players.ts`.

### Why it can be trusted

It plays by the game's own rules, bundled as they are. `simulate/memory.ts` only keeps the game from working out the same thing twice, and works one answer in 499 out again to see that it still holds. If it stops because one does not, correct what that answer hangs on there. `pnpm simulate --check` plays everything without the memory too, and compares every figure.

The pacing test (`src/playtest/player.test.ts`) uses the same players and the same speed.
