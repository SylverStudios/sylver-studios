import cloudflare from "@cloudflare/oxlint-config/vite-plus";
import { defineConfig } from "vite-plus";

/** Downbeat Live's sound and art kits are built elsewhere and copied in as they are. */
const kits = ["games/downbeat-live/src/percussion/*.js", "games/downbeat-live/src/stage/*.js"];

/** The website and the 2019 games are kept as they were written. */
const old = [
  "site/**",
  ...["circuit-simulator", "ferryman", "supervirus", "tmm"].map(
    (game) => `games/${game}/public/**`,
  ),
];

export default defineConfig({
  staged: {
    "*": "vp check --fix",
  },
  fmt: {
    ignorePatterns: [
      "games/trio/trio.html",
      "games/downbeat-live/downbeat-live.html",
      "games/violent-vinyl-ducks/public/audio/manifest.json",
      ...kits,
      ...old,
    ],
  },
  lint: {
    extends: [cloudflare],
    env: cloudflare.env,
    ignorePatterns: [...cloudflare.ignorePatterns, ...old, ...kits],
    options: { typeCheck: true },
    jsPlugins: [{ name: "vite-plus", specifier: "vite-plus/oxlint-plugin" }],
    rules: {
      "no-console": ["error", { allow: ["error"] }],
      "typescript/no-non-null-assertion": "off",
      "vite-plus/prefer-vite-plus-imports": "error",
    },
  },
  run: {
    cache: true,
  },
});
