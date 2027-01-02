# Trump Money Maker 2

A clicker game made with Phaser. Click the trust fund, hire (and fire) your cronies, build what he really built, live with what you decide about it, and buy your way from one era of his life to the next.

There are six eras.

To change anything, read [ARCHITECTURE.md](ARCHITECTURE.md).

```sh
pnpm install       # once, from the top of the repository
pnpm dev           # http://127.0.0.1:5274
pnpm check         # types
pnpm test          # rules, saves, facts and pacing
pnpm test:browser  # builds the game and plays it in Chromium (set CHROMIUM_BIN)
```

Keys: Space clicks, `1` builds the next thing in the first row, and `F`, `R`, `B` and `L` hire Fred Trump, Roy Cohn, John Barron and Louise Sunshine, and fire them once the red button is up. Hold a button to keep buying. Hover over a label, or hold a finger on it, to have it explained.

## Hosting it

`pnpm build` puts the whole game in `dist`. Copy that folder anywhere that serves static files, in a subfolder if you like: every address in it is relative. There is no server side.

- Link to the folder with its last slash (`/games/tmm-2/`), or the files are looked for one level up.
- The names in `dist/assets` change with every build, so they can be cached forever. Everything else keeps its name, so let browsers check those again.
- `og:image` in `index.html` has the full address of `share.png`, for the picture when the link is shared. Change it if the game moves.
- Read [CREDITS.md](CREDITS.md) first. The rights to the voice recordings are not cleared.

The save is in the player's browser, under `tmm2.game`, and belongs to the address it was played at. Moving the game to another domain starts everybody over, unless they carry their save across from the settings.

## Looking inside

- `document.body.dataset.ready` is `"true"` once the game can be played, and `dataset.card` says which card or banner is up. The browser tests wait for both.
- To start from any point, put a save in `localStorage["tmm2.game"]` before the page loads. Only `version` and the fields you care about are needed: `{"version":1,"state":{"era":"casinos","cash":1e6,"mechanics":{"works":{"seed":7}}}}`. Without `savedAt` it counts as twelve hours away, so add the time in milliseconds to skip that.

## Where things live

- `src/economy` is the whole game with no Phaser in it. State is plain data and every action returns a new state, or `null` when the check bounces. Timed or permanent multipliers go in `state.effects`.
- `src/economy/cronies.ts` lists the people you can hire and every number in the rules below. Adding one is a row there and a sheet at `public/art/person-<id>.png` with nine 72px frames: standing, four doing their job, four being fired. Why you would fire them, how they really left and what they did for you (`deeds`) are real events, so each carries its source. A new kind of job also needs a line in `rates`.
  - `state.working` says who works for him, and `state.gone` who has left in this era.
  - None of this moves while the game is closed, asleep or behind a letter (`watching` in `advance`), or while a decision is open.
- `src/playtest/player.ts` is a simulated player. Its test fails if an era gets much shorter or longer, or if minding the odds stops being worth it.
- `src/content/tips.ts` writes every tooltip from the current state, and `src/ui/tips.ts` shows them. A new label needs a `TipSpot` with its bounds and its text. Anything pressable under a label must ask `tips.claims(pointer)` first, so that a tap for an explanation does nothing else.
- `src/economy/eras.ts` lists the six eras. `src/mechanics` holds everything that happens in them: what he buys and decides, who crosses the screen, his phone, the book, the achievements.
- `src/map` draws the map of each era and what he does on it.
- `src/settings.ts` keeps volumes, shake and reduced motion, apart from the save.
- `src/layout.ts` places every region of the screen.
- `src/session.ts` connects the economy to the clock and `localStorage`.
- `src/scene.ts` turns actions into spectacle. The effects are in `src/juice`, the pieces of the screen in `src/ui`.
- `src/display.ts` sets the internal resolution, which is the size of an art pixel.
- `src/enlarge.ts` keeps the letters evenly thick where an art pixel is one and a half or two and a half pixels of the screen.
- `src/art/art.ts` lists every texture in `public/art` with its frame size, Trump's animations and the shared colors. `src/art/drawn.ts` draws the button rims, dock buttons and counter edge in code, because they have to meet the pixel grid exactly.
- `src/audio/lines.ts` lists what Trump says at each moment, and `src/audio/voice.ts` decides whether he says it. Every line is a real recording in `public/audio/voice`, and a `sources*.json` beside them gives its transcript, event, date and URL; a test fails if a clip and its source ever part ways. ARCHITECTURE.md covers the rules and how to add a line.
- `src/audio/director.ts` plays everything. He never talks over himself, and music and effects drop while he speaks.
- `src/content/news.ts` runs Trump's own quotes on the ticker, from `public/content/news-bank.json`. Each era shows only what he said in it, by the dates in `SPANS`, and what he said later about it, marked `about`. The bank holds real quotes and headlines tagged by era and topic; the headlines and co-written lines are not shown for now. Everything in it is sourced. An entry's `note` is our commentary, never a quote. An excerpt whose cut end is unknown stays off the ticker until its `cut` says where the ellipsis goes.

## Generated assets

- `python3 tools/build-fonts.py` rebuilds the bitmap fonts from the OFL fonts in `tools/fonts`.
- `public/art` was made with Retro Diffusion (`rd_core__painterly` for Trump, his cronies, the logo, the money, the frame and the maps), then cut out, shrunk and packed into sheets. Trump comes in two sizes: `trump` for wide screens and `trump-near` for phones, which `node tools/near-hands.mjs` makes with his hands held closer. Money is the real thing with a blond wig on the portrait and nothing else changed: the bills follow the green-and-black pre-1996 notes. `money` is what flies around. The favicon is drawn separately at 16 and 32 pixels, because his full face is too busy that small, and shows him mid-babble. Short shop buttons use the `-small` icons.
- Sound effects (`eleven_text_to_sound_v3`) and music (`eleven_music_v2_5`) in `public/audio` were made with ElevenLabs, then trimmed and leveled. For the score, each take was cut into a loop, moved to its era's key and tempo, and given a chiptune lead that plays the motif from the first era's march.
- `uv run tools/build-music-parts.py` makes the drums, bass and tune that clicking adds to each era's music. They are synthesized. It needs ffmpeg.
