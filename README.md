# king-repo

Monorepo for all projects, managed with [Vite+](https://viteplus.dev) (`vp`) and pnpm workspaces.

## Layout

- `apps/` — applications
  - `apps/slop-shop/`
- `packages/` — shared libraries
- `tools/` — internal tooling and generators

## Development

```bash
vp install          # install dependencies (or: pnpm install)
vp run ready        # format, lint, and type check the whole repo
vp check            # format + lint + type check
vp run -r test      # run tests in every package
vp run -r build     # build every package
```

Add a new app or library with `vp create vite:application` or `vp create vite:library` from the repo root.

## Offline trio relay

Open [`trio.html`](trio.html) in a browser to play Bellward. Use **Appearance** to switch to Dead Air without restarting, or **Watch preview** to see a recorded solo clear. The file runs offline without a server or install.

To edit or add a skin, see the [skin contract](encounter/skins/README.md) and rebuild with `node encounter/build.mjs`.
