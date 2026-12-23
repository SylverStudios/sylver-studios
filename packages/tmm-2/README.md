# Trump Money Maker 2

A Phaser remake of [Trump Money Maker](https://github.com/SylverStudios/trump-money-maker). This is the vertical slice: click the trust fund, mint bigger money, hire (and fire) the Cabinet and cover the map in tenements.

```sh
pnpm dev           # http://127.0.0.1:5274
pnpm test          # economy, saves and formatting
pnpm test:browser  # plays the built game in Chromium (set CHROMIUM_BIN)
```

Keys: Space clicks, `M` mints, `F` hires Fred Trump or takes another loan, `R` does the same for Roy Cohn, `1` buys a tenement. Hold a button to keep buying, and hold FIRE to fire someone.

## Where things live

- `src/economy` is the whole game with no Phaser in it. State is plain data and every action returns a new state, or `null` when the check bounces. Timed or permanent multipliers go in `state.effects`; a new property goes in `balance.ts`, and the compiler lists what else it needs.
- `src/economy/cabinet.ts` lists the people you can hire. Adding one is a row there and a sheet at `public/art/person-<id>.png` with nine 72px frames: standing, four doing their job, four being fired. A new kind of job also needs a line in `rates`. Firing someone pays half of what they alone earned you since they were hired, and triples their next asking price.
- `state.gilded` lists the states that have turned gold; `gildedShare` in `src/economy/territory.ts` reaches 1 at fifty.
- `src/session.ts` connects the economy to the clock and `localStorage`.
- `src/scenes/game.ts` turns actions into spectacle. The effects are in `src/juice`, the pieces of the screen in `src/ui`.
- `src/ui/us-map.ts` gives a city its own building only where there is room (`PLOT`). Other cities build in the nearest of those, and a number counts what stands there, so the map holds any number of buildings.
- `src/display.ts` sets the internal resolution, which is the size of an art pixel.
- `src/art/art.ts` lists every texture in `public/art` with its frame size, Trump's animations and the shared colours. `src/art/drawn.ts` draws the button rims, toggles and counter edge in code, because they have to meet the pixel grid exactly.
- `src/audio/voice.ts` lists what Trump says at each moment and how long he must have been quiet first. Every line is a real recording in `public/audio/voice`, and `sources.json` beside them gives its transcript, event, date and URL; a test fails if a clip and its source ever part ways. To add a line, copy both in and name the clip in `VOICE_LINES`.
- `src/audio/director.ts` plays everything. He never talks over himself, and music and effects drop while he speaks.
- `src/content/news.ts` runs Trump's own quotes on the ticker, from `public/content/news-bank.json`. The bank holds 585 real quotes and headlines tagged by era and topic; the headlines and co-written lines are not shown for now. Everything in it is sourced. An entry's `note` is our commentary, never a quote. An excerpt whose cut end is unknown stays off the ticker until `CUT_AT_END` or its text says where the ellipsis goes.

## Generated assets

- `node tools/build-map.mjs` redraws the state map and city list from Census shapes.
- `python3 tools/build-fonts.py` rebuilds the bitmap fonts from the OFL fonts in `tools/fonts`.
- `public/art` was made with Retro Diffusion (`rd_core__painterly` for Trump, the Cabinet, the logo, the money, the frame and the map, `rd_lite__painterly` for small props), then cut out, shrunk and packed into sheets. Trump comes in two sizes: `trump` for wide screens and `trump-small` for phones. The small one has its eyes redrawn larger so the squint reads. Money is the real thing with a blond wig on the portrait and nothing else changed: the bills follow the green-and-black pre-1996 notes. `money` is what flies around, `mint` and `mint-small` are the shop icons, where bills are folded to fit. The favicon is drawn separately at 16 and 32 pixels, because his full face is too busy that small, and shows him mid-babble. Short shop buttons use the `-small` icons. The land in `us-land.png` is painted over the shapes from `build-map.mjs`, so changing the map size means repainting it.
- Sound effects (`eleven_text_to_sound_v3`) and music (`eleven_music_v2_5`) in `public/audio` were made with ElevenLabs, then trimmed, levelled and, for music, crossfaded into loops.
