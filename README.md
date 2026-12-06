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
