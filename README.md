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

How a game is made is up to the game. `games/slop-shop` is a placeholder with nothing in it yet.

```sh
pnpm install
pnpm build                  # builds every game, then checks the rules above
pnpm --filter trio build    # builds one
pnpm ready                  # formatting, lint, types and every build
pnpm -r test
pnpm -r run test:browser    # needs Chromium; CHROMIUM_BIN picks one
```

CI runs these for the games a change touches, and for every game when the change is to something they share. `.github/plan.mjs` decides which, and prints its plan in the `lint` job.

This line is a trial of the CI plan and will not be merged.
