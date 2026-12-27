import cloudflare from "@cloudflare/oxlint-config/vite-plus";
import { defineConfig } from "vite-plus";

/** Downbeat Live's sound and art kits are built elsewhere and copied in as they are. */
const kits = ["games/downbeat-live/src/percussion/*.js", "games/downbeat-live/src/stage/*.js"];

/** The 2019 games are kept as they were written. */
const old = ["circuit-simulator", "ferryman", "supervirus", "tmm"].map(
  (game) => `games/${game}/public/**`,
);

/**
 * In the website: the articles, the files it serves as they are, and what was ported from the
 * design unchanged. Its code is formatted with everything else, and typed by its own build.
 */
const site = [
  "site/content/**",
  "site/public/**",
  "site/src/styles.css",
  "site/src/liquid/bath.ts",
  "site/package-lock.json",
];

export default defineConfig({
  staged: {
    "*": "vp check --fix",
  },
  fmt: {
    ignorePatterns: [
      "games/trio/trio.html",
      "games/downbeat-live/downbeat-live.html",
      "games/downbeat-live/downbeat-live-grooves.html",
      "games/downbeat-training/downbeat-training.html",
      "games/downbeat-training/music-guide/downbeat-music.html",
      ...kits,
      ...old,
      ...site,
    ],
  },
  lint: {
    extends: [cloudflare],
    env: cloudflare.env,
    ignorePatterns: [...cloudflare.ignorePatterns, ...old, ...kits, "site/**"],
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
