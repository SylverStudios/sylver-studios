# sylverstudios.dev

[sylverstudios.dev](https://sylverstudios.dev): the games first, and the blog.

The site is an [Effect UI](https://effect.website) application written in TypeScript. Every page is rendered to an HTML file when the site is built, and the browser then takes the same components over, so moving between pages does not reload. The pool of liquid silver and the foil cards are drawn with Three.js. There is no server: Cloudflare serves the built files.

## Run it

```sh
pnpm install         # once, at the root of the repository: the games are built with pnpm
cd site
npm install
npm run games        # builds the published games and copies them into public/
npm run dev          # http://localhost:5173, pages are rendered as you ask for them
npm run build        # games, types, then every page into dist/
```

To see the built site exactly as Cloudflare serves it, with its redirects and its 404 page, run `npm run build` and then `npx wrangler dev`.

## Write a post

Add `content/posts/YEAR-MONTH-DAY-title.md`:

```md
---
title: What Event Sourcing Changed in My Head
date: 2026-05-12T00:00:00Z
section: blog
tags: elixir, phoenix, event-sourcing
author: Aaron
twitter: shamshirz
image: /assets/images/elixir-conf-small.jpg
---

The first paragraph is also the summary in the blog's list and in the feed.
```

- `date` is an instant in UTC, ending in `Z`. The post's address comes from it and from the file's name: `/blog/2026/05/12/title`. Changing either moves the post, so leave published ones alone.
- `section` is `blog` or `news`. `tags`, `author`, `twitter` and `image` are optional. `image` is the thumbnail in the list.
- The text is CommonMark with tables. Raw HTML and footnotes are not allowed, and the build stops on anything it does not know. What used to be an HTML snippet is one of these:

| Write                                             | For                                    |
| ------------------------------------------------- | -------------------------------------- |
| `::YouTube{id="HN7kaWljVik" start="49"}`          | A video                                |
| `::Embed{src="https://…" height="400"}`           | A live example in a frame              |
| `::Button{href="/games/tmm-2" label="Play"}`      | A button                               |
| `::Stamp{text="Published 2019"}`                  | A small stamp                          |
| `:::Figure` … `:::`                               | A picture with its caption             |
| `:::Note` … `:::`, `:::Callout` … `:::`           | A boxed aside                          |
| `:::ImageWithQuote` … `:::`                       | A picture beside a quote               |
| `:Thumb[]{src="/assets/x.webp" alt="…" href="…"}` | A small picture at the start of a line |
| `:Portrait[]{src="/assets/x.webp" alt="…"}`       | A round portrait                       |
| `:Sup[1]`                                         | Raised text, such as a note's number   |

Straight quotes, `--`, `---` and `...` are set as curly quotes, dashes and an ellipsis. Code listings are colored when the site is built. Pictures go in `public/assets/`.

There are no drafts: open a pull request, and run the Website workflow on the branch for a preview address.

### Before publishing

- [ ] Optimize images: https://squoosh.app/
- [ ] The post has a clear objective: [Write Posts Developers will read](https://refactoringenglish.com/chapters/write-blog-posts-developers-read/)
- [ ] The social media card looks right
- [ ] Distribute to [ElixirStatus](https://elixirstatus.com/), Elixir Radar and the Elixir Slack
- [ ] Cross-post on Substack

## Publish a game

The games live in `../games/<slug>/`, and each describes itself in its `game.json` (see the README at the root). The site publishes only the games listed in `_data/games.json`, each at the address given there:

```json
{ "tmm-2": "/play/tmm-2/" }
```

- A modern game's build is served from `/play/<slug>/` and its page is `/games/<slug>`. The home page shows the modern games newest first, with the newest on the biggest card. Games released on the same day keep the order they have in `_data/games.json`.
- A classic game is one of the four made between 2013 and 2019. Its page is `/games/<slug>` like any other, and its card is one of the smaller, quieter ones under the modern games on the home page, newest first. No word on the site names it as a classic. Its files keep the address they have always had, under `/assets/`.
- Everything the site shows of a game comes from its `game.json`: title, description, date, the Alpha stamp and the input icons, the art on its card and the symbol on its back, and the controls listed under its frame. The pictures on its card are files in the game's own folder that `game.json` names. The README at the root lists the keys. A game with no `published` date shows none, and a game that does not describe its card still gets a plain one.
- The site keeps nothing of its own about any one game. Publishing a game is one line in `_data/games.json`, with no change under `src/`.
- A game whose build has a `share.png` gets it as the picture in link previews of its page. The site also serves it at `/games/<slug>/share.png`, the address the games name in their own pages. The pictures on a game's card are served beside it, such as `/games/tmm-2/card/figure.webp`.

## Addresses

Every address the site answers is a route in `src/routes.ts`, and `src/entry.server.ts` lists the ones to render into files. Cloudflare serves files and nothing else, so an address without a file is a 404.

Old addresses keep working. The dated addresses of posts answer with and without `.html`, and the dated addresses the classic games' pages used to have, such as `/games/2019/03/16/tmm`, redirect to `/games/<slug>` (both in `public/_redirects`). `/feed.xml` keeps its entry IDs. `/archive` is the posts by tag, with the same anchors. The headings inside a post keep the anchors they had.

## Deployment

The Website workflow (`../.github/workflows/site.yml`) builds the site with its games and uploads it:

- A pull request that touches `site/` is built, and nothing is uploaded.
- A merge to main that touches `site/` or `games/` goes live.
- Run the workflow by hand on a branch to get a preview address, printed in its log.

A tab that was open before a deploy keeps running the site it loaded until its next change of page. It then finds that its script has been replaced and loads that page afresh, so it never asks the new site for files only the old one had.

The site is a Cloudflare Worker named `sylverstudios`, in the "Sylver Studios" account, that serves only the files in `dist/`. `wrangler.jsonc` says how addresses are answered, `public/_redirects` keeps the old addresses, and `public/_headers` lets the classic games run in their frame. The workflow signs in with the `CLOUDFLARE_API_TOKEN` secret. The `www` and http redirects are settings on the domain in Cloudflare, not files here.
