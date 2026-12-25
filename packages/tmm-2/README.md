# Trump Money Maker 2

A Phaser remake of [Trump Money Maker](https://github.com/SylverStudios/trump-money-maker). Click the trust fund, mint bigger money, hire (and fire) the Cabinet, build what he really built, live with what you decide about it, and buy your way from one era of his life to the next.

The game is at the plain address, `index.html`, and covers three eras so far. `away.html` is the game's old address, and only sends you to the plain one.

To add a mechanic, read [ARCHITECTURE.md](ARCHITECTURE.md).

```sh
pnpm install       # once, from the top of the repository
pnpm dev           # http://127.0.0.1:5274
pnpm check         # types
pnpm test          # rules, saves, facts and pacing: a few minutes, because it plays whole games
pnpm test:browser  # builds the game and plays it in Chromium (set CHROMIUM_BIN)
```

Keys: Space clicks, `M` mints, `1` builds the next thing in the first row, and `F`, `R`, `B` and `L` hire Fred Trump, Roy Cohn, John Barron and Louise Sunshine or take them up a level. Hold a button to keep buying. Hold FIRE to fire someone loyal; once they turn, one press does it. Hover over a label, or hold a finger on it, to have it explained.

## Hosting it

`pnpm build` puts the whole game in `dist`. Copy that folder anywhere that serves static files, in a subfolder if you like: every address in it is relative. There is no server side.

- Link to the folder with its last slash (`/games/tmm-2/`), or the files are looked for one level up.
- The names in `dist/assets` change with every build, so they can be cached for ever. Everything else keeps its name, so let browsers check those again.
- For a picture when the link is shared, `og:image` in `index.html` needs the full address of `share.png`, which depends on where the game ends up.
- Read [CREDITS.md](CREDITS.md) first. The rights to the voice recordings are not cleared.

The save is in the player's browser, under `tmm2.away.save`, and belongs to the address it was played at. Moving the game to another domain starts everybody over, unless they carry their save across from the settings.

## Looking inside

- `?regions` draws every region of the screen.
- `document.body.dataset.ready` is `"true"` once the game can be played, and `dataset.card` says which card or banner is up. The browser tests wait for both.
- To start from any point, put a save in `localStorage["tmm2.away.save"]` before the page loads. Only `version` and the fields you care about are needed: `{"version":4,"state":{"era":"casinos","cash":1e6,"mechanics":{"works":{"seed":7}}}}`. Without `works` it is taken for a save of the older game and refused. Without `savedAt` it counts as twelve hours away, so add the time in milliseconds to skip that.

## Where things live

The rules of the game are in `src/away`, on top of everything below. An earlier game with seven eras shared this code. It can no longer be played, but its numbers, rows and mechanics are still here, as a source for the eras to come.

- `src/economy` is the whole game with no Phaser in it. State is plain data and every action returns a new state, or `null` when the check bounces. Timed or permanent multipliers go in `state.effects`; a new property goes in `balance.ts`, and the compiler lists what else it needs.
- `src/economy/cabinet.ts` lists the people you can hire and every number in the rules below. Adding one is a row there and a sheet at `public/art/person-<id>.png` with nine 72px frames: standing, four doing their job, four being fired. How they turn, how they flip and their named levels (`deeds`) are real events, so each carries its source. A new kind of job also needs a line in `rates`.
  - There are fewer seats than people. `state.seats` says who is in office.
  - Loyalty lasts `shelfLife` seconds of play. Then they turn: their buff becomes a cost for `SWEAT_SECONDS`, and firing them pays everything they earned you since they were hired. Firing them earlier pays a quarter.
  - Leave them to sweat and they flip, which costs that same amount, up to half your cash.
  - Whoever leaves keeps their level and stays away for a while, longer after a flip.
  - None of this moves while the game is closed, asleep or behind a letter (`watching` in `advance`).
- `src/economy/player.ts` is a simulated player. Its test fails if the first run gets much faster or slower, or if firing people on time stops being worth it.
- `src/content/tips.ts` writes every tooltip from the current state, and `src/ui/tips.ts` shows them. A new label needs a `TipSpot` with its bounds and its text. Anything pressable under a label must ask `tips.claims(pointer)` first, so that a tap for an explanation does nothing else.
- `state.gilded` lists the states that have turned gold; `gildedShare` in `src/economy/territory.ts` reaches 1 at fifty.
- `src/economy/eras.ts` lists the seven eras and the purchase that ends each. `src/mechanics` holds everything that plugs into them.
- `src/settings.ts` keeps volumes, shake and reduced motion, apart from the save.
- `src/layout.ts` places every region of the screen. Add `?regions` to the address to see them.
- `src/session.ts` connects the economy to the clock and `localStorage`.
- `src/scenes/game.ts` turns actions into spectacle. The effects are in `src/juice`, the pieces of the screen in `src/ui`.
- `src/ui/us-map.ts` gives a city its own building only where there is room (`PLOT`). Other cities build in the nearest of those, and a number counts what stands there, so the map holds any number of buildings.
- `src/display.ts` sets the internal resolution, which is the size of an art pixel.
- `src/art/art.ts` lists every texture in `public/art` with its frame size, Trump's animations and the shared colours. `src/art/drawn.ts` draws the button rims, dock buttons and counter edge in code, because they have to meet the pixel grid exactly.
- `src/audio/lines.ts` lists what Trump says at each moment, and `src/audio/voice.ts` decides whether he says it. Every line is a real recording in `public/audio/voice`, and a `sources*.json` beside them gives its transcript, event, date and URL; a test fails if a clip and its source ever part ways. ARCHITECTURE.md covers the rules and how to add a line.
- `src/audio/director.ts` plays everything. He never talks over himself, and music and effects drop while he speaks.
- `src/content/news.ts` runs Trump's own quotes on the ticker, from `public/content/news-bank.json`. Each era shows only what he said in it, by the dates in `SPANS`, and what he said later about it, marked `about`. The bank holds 585 real quotes and headlines tagged by era and topic; the headlines and co-written lines are not shown for now. Everything in it is sourced. An entry's `note` is our commentary, never a quote. An excerpt whose cut end is unknown stays off the ticker until `CUT_AT_END` or its text says where the ellipsis goes.

## Generated assets

- `node tools/build-map.mjs` redraws the state map and city list from Census shapes.
- `python3 tools/build-fonts.py` rebuilds the bitmap fonts from the OFL fonts in `tools/fonts`.
- `public/art` was made with Retro Diffusion (`rd_core__painterly` for Trump, the Cabinet, the logo, the money, the shop tenement, the frame and the map), then cut out, shrunk and packed into sheets. Trump comes in two sizes: `trump` for wide screens and `trump-small` for phones. The small one has its eyes redrawn larger so the squint reads. Money is the real thing with a blond wig on the portrait and nothing else changed: the bills follow the green-and-black pre-1996 notes. `money` is what flies around, `mint` and `mint-small` are the shop icons, where bills are folded to fit. The favicon is drawn separately at 16 and 32 pixels, because his full face is too busy that small, and shows him mid-babble. Short shop buttons use the `-small` icons. The land in `us-land.png` is painted over the shapes from `build-map.mjs`, so changing the map size means repainting it.
- Sound effects (`eleven_text_to_sound_v3`) and music (`eleven_music_v2_5`) in `public/audio` were made with ElevenLabs, then trimmed and levelled. For the score, each take was cut into a loop, moved to its era's key and tempo, and given a chiptune lead that plays the motif from the first era's march.
