# Tools for working on the game

Three commands, run from this game's folder (`games/tmm-2`) after `pnpm install`. All have `--help`. What they make goes into `tools/out`, which git leaves out.

- `pnpm pictures` takes pictures of named moments of the game, and compares two versions of it.
- `pnpm simulate` plays whole games by simulation, and prints how long they take and how they feel.
- `pnpm copy` opens the copy desk, where every word in the game is read and rewritten as the game draws it.

## Pictures

```sh
pnpm pictures finale crony-turned --against main
```

This builds the game as it is in this folder and as it is on main, brings both to the same two moments at four sizes, and writes a sheet for each scene that differs: before, after, and every changed pixel in red. It also prints how many pixels that is and where. Without `--against` it makes one sheet for each scene. `pnpm pictures --list` says what scenes there are, and `--crop shop --zoom 4` looks closely at one part.

**When to use something else.** For one look at one place, open the game in a browser and take a screenshot, or record the screen if it is about movement. This command adds the staged games, the same frame every time, the check that a scene shows what it claims, all sizes at once, and before and after.

It needs Chromium, by the name `chromium` or by `CHROMIUM_BIN`. A picture takes about six seconds. Expect a quarter of an hour for every scene at every size, so name the scenes you need.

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
- `zone` is where he is, for a scene at night: it is noon in New York, and two in the morning in "Asia/Tokyo".
- `says` puts other words in place of the game's own, for a text of a length that nobody has written yet.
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

## The copy desk

```sh
pnpm copy                                   # opens it at http://127.0.0.1:5275/copy.html
pnpm copy apply ~/Downloads/tmm2-copy-2026-12-30.json --dry
pnpm copy apply ~/Downloads/tmm2-copy-2026-12-30.json
```

On the left is everything there is to read, put together by what it is about, with a search and filters. In the middle is every line of one entry, to edit in place, with where it comes up, its sources, a status and a note. On the right is the game itself, at three sizes, with the line where it belongs. It draws again when the typing stops. Under each picture is how many lines the words take now and took before, how full their card is, and how long they stay up. What is cut off, has to be scrolled or is gone too soon is in red.

An example. To make the story of the Commodore land:

1. Search for "commodore", open it, and type in `text`. The tabs over the pictures switch between its story, the shop and the map.
2. Press Done, or Flag it with a note such as "needs context".
3. Press Export. Everything is also kept in the browser, and Import reads a file back.
4. `pnpm copy apply <file>` writes the edits into the data and the code, each the way it was written there, and prints the flags and notes. Then read `git diff`, and run the tests.

`apply` refuses a piece by its name, and says why, if the game says something else now than when it was edited, if it is locked, or if a real quote in it is no longer word for word. It writes the rest.

**What it said before.** Under a piece that the rewrite from the sources changed, the desk prints what it said before that, from `copy/earlier.json`. Nothing else reads that file, and nothing updates it.

**What really happened.** On the right, above the pictures, is the story behind the line: what happened, when, where and to whom, what is in doubt, and the sources. A crony has a short life of theirs there. Under a line is what that one line means, where it needs saying. The filters find what is in doubt and what has no background yet.

**Quotes.** Beside a quote of his are what he was asked, the words around it, and one or two others that could stand there. "Use this one" picks one, Export carries it, and `apply` writes the words, the day, the credit and the source together. A recording cannot be swapped, because another quote needs a recording of its own. Nor can a post, which has likes and reposts of its own.

**What is locked.** Quotes, posts, headlines, dates and who said so. They are real, so nobody can type over them, but they can be flagged. `copy/fields.ts` says what every string in the data is. A string that it does not know fails the test.

**As pages beside a build.** `pnpm build && pnpm copy build` adds `copy.html`, `copy-stage.html` and the folder `copy` to `dist`. The game's own build has none of them. The preview has a memory of its own, so a game that somebody plays at the same address is safe.

### The background notes

Each is a file in `copy/background`, one for each subject, and none of them is in the game's build. `pnpm copy notes` counts what they cover and lists what is in doubt. A note has these parts, in this order:

```md
# What it is about

## Pieces

- things/commodore
- ticker/q-19801006-*

## What happened

## Line by line

- `things/commodore/text`: What this one line means.

## In his words

### `ticker/q-19801006-to-me-ambition-is-a-bad`

What he was asked, and why.

> The words around it, exactly as he said them.

#### Another quote, exactly as he said it

- Date: 1980-10-06
- Where: Playboy
- Source: https://...
- Cut: start

Why it fits: In a line.

What he was asked, and why.

> The words around it.

## In doubt

## Sources

- [What it is](https://...)
```

A name under Pieces stands for everything in it, and a star for anything. "Line by line", "In his words" and "In doubt" are there only where they are needed. `Where` and `Cut` (`start`, `end` or `both`, for a sentence that is not whole) can be left out. A heading under "In his words" can name several pieces that have the same quote, with a comma between them. The test fails if a note names a piece that is gone, or a quote has no words around it or nothing to pick.

### When the game says something new

A new string in the data is found by itself, if its field is in `copy/fields.ts`. Something new in the code needs a moment that it can be seen in. `pnpm copy find` plays the game to every moment in `copy/survey.ts` and writes what came up into `copy/found.json`. If it names a piece that never did, add a moment (`copy/desk/states.ts`) and run it again. If nobody can ever see it, say why in `UNSEEN` in `copy/places.ts`. The test `copy/copy.test.ts` fails until one of the two is done.

### How it works

No file of the game knows about the desk. `copy/plugin.ts` wraps every string of the code as the desk is built, so that it asks first what it says now. The data is changed in the lists that the running game has read. `copy/desk/stage.ts` then brings the real game to the moment, with its clock held by `pictures/stopwatch.ts`, so what is drawn is what the game draws.
