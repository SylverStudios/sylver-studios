# Violent Vinyl Ducks

Vinyl ducks drift around a lovely pool and destroy each other. You only watch. The game is written in [Blood](https://github.com/anomalyco/blood) and compiled to WebAssembly; the JavaScript in `host/` only does what WebAssembly cannot, such as calling WebGL2.

## Build and look

```sh
cd games/violent-vinyl-ducks
pnpm run setup    # installs Blood, Clang and wasm-ld under ~/.cache: about 1.5 GB, no root needed
pnpm build        # writes dist/
pnpm start        # serves dist/ at http://127.0.0.1:5173
pnpm test         # Blood tests, then checks that WebAssembly plays the same match as native code
pnpm test:browser # the built game in headless Chrome
pnpm screenshot "seed=42&at=12&follow=1&distance=3" duck.png 1280x720
pnpm blood test -k "every duck"   # any Blood command, with the right version
pnpm blood run play -- 42 1800    # plays seed 42 for 1800 steps without a picture
pnpm blood run review -- 42       # the shots and narration the show chooses for that match
pnpm lines                        # rewrites src/show/lines.blood after the audio manifest changes
```

`pnpm screenshot` takes a fourth argument, a list of things to do before the picture: a number waits that many seconds, `#id` or `.class` clicks the first match once it exists, and anything else is pressed as a key. A size taller than it is wide is shown as a phone would show it.

```sh
pnpm screenshot "seed=42" slip.png 1280x720 "#begin,#back-2,#bet-tab,#stake-25,#back-2,1"
pnpm screenshot "seed=42" view.png 390x844 "#begin,12,KeyV,2"
```

`review` is the quick way to judge the director and the narrator: it lists every cut, every glide and every line with its time, and ends with cuts a minute, the share of time on the whole pool, and how many defeats the camera was in place for.

`play` also has tools for judging and tuning the fights:

```sh
pnpm blood run play -- matches 300   # who wins, who defeats whom, match length, causes
pnpm blood run play -- habits 50     # how each duck spends its time, and how often it hits
pnpm blood run play -- story 42      # one match told event by event, with times for `at`
pnpm blood run play -- check 60      # stops at the first broken rule
```

Balance lives in `src/sim/stats.blood`: `might` scales the harm a duck does, and `tough` the harm it takes, so a lower `tough` is a tougher duck. Luck decides a lot, so compare at least 300 matches.

`pnpm run setup` works on Linux and on macOS with Apple silicon. On macOS, Blood also needs Apple's command line tools (`xcode-select --install`). Every checkout on a machine shares one install. `VVD_TOOLCHAIN` puts it somewhere else.

**Without Blood**, `pnpm build` still succeeds: it writes a page that says the ducks are missing, and the tests skip. That keeps the other games buildable for everyone. Where `CI` is set, as on GitHub and Netlify, the build installs Blood by itself, so the real game is always what gets tested and published. On GitHub the install and build take about 40 seconds.

Screenshots and browser tests use `CHROMIUM_BIN`, or a Chromium that Playwright downloaded, or `chromium`. They draw in software, so they say nothing about frame rate, and a match runs slower than the clock. `VVD_GPU=1` makes them use the machine's graphics card instead, which is how the pictures of a running match are taken. For frame rate, open the game with `?stats` on a real graphics card.

### Address options

| Option                     | Meaning                                                 |
| -------------------------- | ------------------------------------------------------- |
| `seed`                     | The match. A number, any word, or a shared ticket.      |
| `begin`                    | Skips the title. Sound still waits for a click or key.  |
| `at`                       | Shows this many seconds into the match and holds still. |
| `motion=reduced`           | Gentle camera, no shake. Set for you if your system is. |
| `bet`                      | Opens the betting slip.                                 |
| `catalog`                  | Opens the Catalog: `catalog=gerald` or `catalog=7`.     |
| `hour`                     | 0 day, 1 sunset, 2 night, and anything between.         |
| `yaw`, `pitch`, `distance` | Where the camera starts: radians, radians, metres.      |
| `follow`                   | Keeps the duck with this id in the middle.              |
| `plug`                     | Pulls the plug after this many seconds.                 |
| `cast`                     | Only these ducks take part: `cast=buzzbill,gerald`.     |
| `lineup`                   | All models, or `lineup=0` to `lineup=23` for just one.  |
| `attack`                   | Perform in the lineup: 1 s each wind, strike, recover.  |
| `damage`                   | Show sample wounds in the lineup; try `air=0.55`.       |
| `heat`                     | Lineup only: from -1 (iced) to 1 (soft).                |
| `zoom`                     | Lineup only: 1 is normal. Use `yaw` and `pitch` too.    |
| `silhouette`               | See only the outlines of the lineup.                    |
| `props`                    | In the lineup, show loose objects instead of ducks.     |
| `air`                      | Holds every duck at this much air, 0 to 1.              |
| `stats`                    | Shows frame rate and the time we spend on each frame.   |

## Layout

`src/` is a Blood workspace. Each folder is a package, and a package can only use those above it in this table, so `sim` cannot know about drawing.

| Folder        | What it owns                                                                                |
| ------------- | ------------------------------------------------------------------------------------------- |
| `src/sim`     | The match: pool outline, water level and current, waves, floating bodies, ducks, events     |
| `src/models`  | The vertex format, shape tools and every model                                              |
| `src/render`  | Shaders, water, pool, light, droplets, and the list of draw commands                        |
| `src/show`    | Camera, director, narrator, sound mix, page elements, Crumbs, the Catalog, and all the copy |
| `src/game`    | Runs a match: real time in, one picture out. Reads the address options                      |
| `src/play`    | Plays matches from the command line                                                         |
| `src/review`  | Watches a match as the show would and prints its shots and lines                            |
| `src/browser` | The WebAssembly module: what the page offers (`host.blood`) and may call (`exports.blood`)  |
| `host/`       | The page: WebGL2, sound, elements, storage, input                                           |
| `public/`     | Copied into `dist/` as it is. Sounds go in `public/audio`, typefaces in `public/fonts`      |

New `.blood` files in a package are picked up by themselves.

## Interfaces

**Simulation.** `World.new(seed)`, then `World.step()` 60 times for each second. A step reads nothing but the world, so a seed always gives the same match, on every machine. `World.events` holds what happened in the latest step; drawing and sound react to it and never write back. Shove ducks with `Body.push(at, impulse)`. `Duck.air` is health, and `Duck.heat` runs from -1, frozen, to 1, soft. Ask `shore(x, z)` how far the edge of the pool is, and `Pool.surface` and `Pool.current` about the water: nothing else should assume a shape or a level. Units are metres, y is up, full water is at 0, and a duck faces +z.

Fights are described by plain fields, so nobody has to guess. `Duck.act` and `Duck.progress` say what a duck is doing (`Winding`, `Striking`, `Recovering`, `Stunned` and so on) and how far through it is. `Duck.weapon` says where the weapon points and how much of it is happening, with a list of what that means for each duck. `gaze`, `look`, `nod`, `fear` and `anger` are for the face, `wounds` for the marks on the vinyl, and `jolt` for squash. `World.things` holds everything loose: lava bombs, ducklings, the beach ball. `World.phase` is where the match stands. `World.moments` lists what is worth watching, best first, with how many seconds remain until each strike.

The world plays match after match by itself. `World.time` starts again every hour, so anything that waves in step with it should repeat in a whole number of hours.

**Models.** The kinds are in `sim.KINDS`. Return a kind's `Model` from `models.build`, built at the plain duck's size: `Duck.size` makes it bigger when it is drawn. A model is a list of parts, each a mesh that turns around a `Joint`. `Mesh.sculpt` skins a distance function (`egg`, `capsule`, `melt`, `carve`), which suits soft bodies; `lathe`, `tube` and `ellipsoid` suit hard parts. `Paint` gives colour, gloss, light through the skin, metal and glow. The vertex shader in `render/ducks.blood` sags and wrinkles any model by its air.

**Drawing.** `Renderer.draw` fills `Frame` with commands and per-copy numbers, and `host/gl.js` runs them in one call. The host has no idea what a duck is: programs, meshes, buffer layouts and render targets are all declared in `render/setup.blood`, so a new effect needs no JavaScript. Shaders share the uniform block in `render/shaders.blood`. To read what has been drawn so far, as the water does, `resolve` a target and bind its colour or depth. Particles are copies in one draw.

**Show.** The show reads the match and never writes to it; `game_tests.blood` pokes every control at random for a match and checks the fingerprint. It pushes `Cue`s: make or change a page element, play a sound, save text. Page elements are styled in `host/style.css`. A click on an element with `data-action="name"` arrives in `Show.action`, a key in `Show.key`, and a finger or the mouse in `Show.point`.

The game runs a second copy of the match `show.LEAD` steps (four seconds) ahead and hands its events to `Show.foresee`, which turns them into `Beat`s. That is how the director is in place before a hit, how the narrator leaves room for something bigger, how betting counts down to the squeak, and how the last hit is slowed from before it lands. A step reads only the world, so the copy is exactly what will happen.

- `director.blood` chooses `Shot`s. Anything as heavy as a defeat gets a cut about 2.4 seconds early and is watched to the end; lesser fights wait for the shot that is on to settle; otherwise it prefers long looks at the whole pool. `camera.blood` turns a shot into an eye and a target, and keeps the eye out of water, tiles, walls, ducks, loose toys, the springboard and the ladders.
- `narrator.blood` takes `Wish`es with a weight and a time they stay worth saying. It never overlaps itself, pauses longer before small remarks, rests each kind of remark for 45 seconds, and picks the line of a group heard longest ago. What was heard is saved, so an evening does not repeat.
- `mix.blood` turns events into sounds placed by distance and side, drops echoes and thins a crowd, and holds the loops and the music for each phase.
- `words.blood` is every name card, warning and catalog page. `lines.blood` is generated from the audio manifest.
- `Show.ticket` is the address that replays the match on screen: `seed=` followed by `World.ticket()`, so a later match of an evening can be shared too.

Saved in the browser under `violent-vinyl-ducks:`: `settings`, `crumbs`, `heard` and `catalog`.

Keys: Enter or Space begins; arrows turn; `+` and `-` zoom; `V` changes view; `[` and `]` follow the previous or next duck; Enter hands the camera back; `B` betting slip; `K` Catalog; `M` sound; `C` captions; `S` share; `F` full screen.

The typefaces are Caprasimo, Barlow Condensed and Fraunces, all under the SIL Open Font License, which is beside them in `public/fonts`.

**Sound.** `Cue.Play`, `Cue.Hold` (loops) and `Cue.Say` (a spoken line with its caption) take an event name from `public/audio/manifest.json`:

```json
{
  "events": {
    "splash.small": { "files": ["sfx/splash.small.1.mp3"], "volume": 0.5, "pitch": 0.1 },
    "narrator.plug.1": {
      "files": ["voice/narrator.plug.1.mp3"],
      "caption": "Something has let go."
    }
  },
  "groups": { "narrator.plug": ["narrator.plug.1"] }
}
```

`host/sound.js` picks one of the `files`, and never the same twice running if there are others. `pitch` varies the speed by up to that share. `loop`, `loopStart` and `loopEnd` (seconds) are for `Cue.Hold`. `Cue.Say` takes an event or a group, and picks a line from a group. An event that is missing is silent. A music track starts at the bar the others have reached, so holding one while releasing another is a crossfade.

## Blood traps

We hit these with Blood 0.0.23, or had to design around them. `docs/guide/traps.md` in Blood's repository has more.

- **`--allow-undefined` breaks native tests.** The browser imports need it, but Blood passes it to the native linker too. So `browser` has no tests, and anything worth testing lives in another package.
- **`--export-memory` is not a flag of `blood build`,** although the guide mentions it. A `cdylib` exports its memory anyway.
- **There are no global variables.** `std.hot.box_new` keeps the game between calls and returns a number for it, which JavaScript sees as a `BigInt`.
- **A trap ends the game.** The game's memory cannot be trusted afterwards, so the page stops and shows where it happened.
- **`match` on an enum copies what is inside,** according to Blood's guide. That is fine for a `Cue`, but keep it out of loops over many things.
- **A test's name shares its namespace with functions.** `test "step"` clashes with `fn step`.
- **A `///` comment must touch what it describes.** Use `//` for a comment on its own.
- **`dbg(x)` returns `x`,** so end a test with `let _ = dbg(x)`.
- **Sines match exactly between native code and WebAssembly,** because Blood has its own. `pnpm test` checks this on a whole match.

To change the Blood version, edit `toolchain` in `src/workspace.blood` and the checksums in `scripts/setup.sh`, then run `pnpm run setup` and `pnpm blood pkg update`.
