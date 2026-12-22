# Trump Money Maker 2

A Phaser remake of [Trump Money Maker](https://github.com/SylverStudios/trump-money-maker). This is the vertical slice: click the trust fund, mint bigger money, hire tellers and cover the map in tenements.

```sh
pnpm dev           # http://127.0.0.1:5274
pnpm test          # economy, saves and formatting
pnpm test:browser  # plays the built game in Chromium (set CHROMIUM_BIN)
```

Keys: Space clicks, `M` mints, `T` hires, `1` buys a tenement. Hold a shop button to keep buying.

## Where things live

- `src/economy` is the whole game with no Phaser in it. State is plain data and every action returns a new state, or `null` when the check bounces. Timed or permanent multipliers go in `state.effects`; a new property goes in `balance.ts`, and the compiler lists what else it needs.
- `src/session.ts` connects the economy to the clock and `localStorage`.
- `src/scenes/game.ts` turns actions into spectacle. The effects are in `src/juice`, the pieces of the screen in `src/ui`.
- `src/display.ts` sets the internal resolution, which is the size of an art pixel.
- `src/art/art.ts` lists every texture and its size. A sheet named in `FINAL_ART` loads from `public/art`; the rest are drawn by `placeholders.ts`.
- `src/content/news.ts` picks what the ticker runs from `public/content/news-bank.json`, 585 real quotes and headlines tagged by era and topic. Everything on the ticker is real and sourced. An entry's `note` is our commentary, never a quote. An excerpt whose cut end is unknown stays off the ticker until `CUT_AT_END` or its text says where the ellipsis goes.

## Generated assets

- `node tools/build-map.mjs` redraws the state map and city list from Census shapes.
- `python3 tools/build-fonts.py` rebuilds the bitmap fonts from the OFL fonts in `tools/fonts`.
- Sound effects (`eleven_text_to_sound_v3`) and music (`eleven_music_v2_5`) in `public/audio` were made with ElevenLabs, then trimmed, levelled and, for music, crossfaded into loops.
