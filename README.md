# sylver-studios

Each game lives in its own directory under `games/`. The website, [sylverstudios.dev](https://sylverstudios.dev), is in `site/`.

## What a game has to do

- Be a package named after its folder, such as `games/trio` with the name `trio`.
- Have a `build` script that writes `dist/index.html` and everything it loads. `dist` is not committed.
- Load its own files with relative addresses, so it works from any folder on a static web server.
- Describe itself to the website in `game.json`:

| Key           | Value                                                                |
| ------------- | -------------------------------------------------------------------- |
| `title`       | The name players see                                                 |
| `slug`        | The folder name                                                      |
| `description` | One line                                                             |
| `published`   | The original publication date, `YYYY-MM-DD`, or `null` until decided |
| `era`         | `modern` or `archive`                                                |
| `controls`    | Any of `keyboard`, `mouse` and `touch`                               |
| `stage`       | `alpha` for a game still being made. Leave it out otherwise          |

The website publishes only the games listed in `site/_data/games.json`, each at the address given there. Merging a game does not publish it.

How a game is made is up to the game.

### How a game looks on the website

A game also owns how the website shows it. All of this is optional, and it is in `game.json` too. A game that says none of it gets a plain card with its initial on the back.

| Key      | Value                                                                                                                                             |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `card`   | The game's card, as below                                                                                                                         |
| `keys`   | The controls listed under the game's frame, one line each: `{ "text": "[Space] or click to dash" }`. A key to press is written in square brackets |
| `touch`  | The same for a phone, shown in place of `keys` on a narrow screen. Either kind of line may have an `icon`: `mouse-pointer-click` or `hand`        |
| `size`   | `[width, height]` in pixels, for a game made at one fixed size. The website scales its frame to fit the screen                                    |
| `posted` | An archive game only: the day its page went up, `YYYY-MM-DD`. It is the date on the card and the address of the page, so it never changes         |

Without `keys`, the website lists the game's `controls` under its frame.

In `card`:

| Key         | Value                                                                                                                                                                                                              |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `glyph`     | The one big character on the back of the card                                                                                                                                                                      |
| `hint`      | The line under the title on the back                                                                                                                                                                               |
| `blurb`     | The text on the front, when `description` is too long for a card. A line break is kept                                                                                                                             |
| `picture`   | The picture on the front. A modern game's is its figure, cut out on a clear background. An archive game's is a screenshot, three wide by two high                                                                  |
| `sky`       | A modern game only: what is behind the figure, `sunburst` or `deep`                                                                                                                                                |
| `token`     | A modern game only: a small piece drawn twice in front of the figure                                                                                                                                               |
| `scatter`   | A modern game only: a small piece scattered seven times behind the figure                                                                                                                                          |
| `placement` | A modern game only: `{ "width", "height", "down", "slide" }`. The size the figure is drawn at in the card's window, which is 362 by 320, how far it sits below the middle, and how far it slides as the card tilts |

`picture`, `token` and `scatter` name files in the game's own folder, such as `card/figure.webp`. Keep them outside `public`, so they stay out of the game's build. The website serves each at `/games/<slug>/` and the same name.

```sh
pnpm install
pnpm build                  # builds every game, then checks the rules above and that every picture named is there
pnpm --filter trio build    # builds one
pnpm ready                  # formatting, lint, types and every build
pnpm -r test
pnpm -r run test:browser    # needs Chromium; CHROMIUM_BIN picks one
```

CI runs these for the games a change touches, and for every game when the change is to something they share. `.github/plan.mjs` decides which, and prints its plan in the `lint` job.
