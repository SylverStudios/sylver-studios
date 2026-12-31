# AGENTS.md

Context for coding agents working on the website. `README.md` covers running it, writing a post and publishing a game. Read it first.

## What this is

sylverstudios.dev: the games first, then the blog. An Effect UI application (`effect` pinned at an exact version, because the UI modules are experimental) in TypeScript, rendered to static files at build time and hydrated in the browser. Three.js draws the liquid silver and the cards. Cloudflare serves `dist/` as files only.

No other UI framework, no CSS framework, no template language.

## Layout

```
index.html            The document every page is rendered into
vite.config.ts        The build: the catalog, the posts, and Effect UI's prerendering
src/
  routes.ts           Every address the site answers
  App.ts              The one component: the pool, the header, and the page for the route
  entry.server.ts     What is rendered to files, plus /feed.xml and /sitemap.xml
  main.ts             The browser's entry: hydrates App
  head.ts             Titles and social tags
  feed.ts             The Atom feed and the sitemap
  styles.css          All the styles
  domain/             Games, posts: plain data and functions
  components/         Header, the shelf of cards, icons, post text
  pages/              A game's page, and the reading pages (blog, post, tags, about, 404)
  liquid/             Three.js: bath.ts (the fluid), card.ts (a foil card), table.ts (the scene), Pool.ts (its mount)
check/
  tab.ts              Checks that an open tab keeps its cards' pictures (npm run check:tab)
build/
  games.ts            Builds the published games into public/, with their card pictures (npm run games)
  catalog.ts          virtual:catalog, the published games as their game.json describes them
  content.ts          virtual:posts, and the Markdown compiler with code colors
  typography.ts       Curly quotes and dashes for post text
  static.ts           Writes feed.xml and sitemap.xml after the pages
content/posts/        The posts
content/pages/        The About pages
public/               Served as it is: fonts, pictures, _redirects, _headers
_data/games.json      Which games are published, and where each build is served
```

## How it fits together

- `App` holds the route, whether the pool is drawing, and which cards are turned over. Pages are views chosen by a `switch` on the route's tag.
- The pool is one canvas that outlives page changes. `Pool.ts` is an Effect UI Mount: it starts `table.ts` and reports Started, Stopped and Flicked. Cards are ordinary links (`#card-<slug>`) that the liquid draws over, so they work without WebGL, with a keyboard and with a screen reader. Without WebGL 2 the Three.js chunk is never fetched and the plain cards stay.
- A click on a card that does not show its front is held in `table.ts` while the card's own spring turns it there, about a fifth of a second, and then made again on the link. With motion reduced it is not held. A game's page puts its card back on its front in the Model, so every way back finds it there.
- The cards are dealt afresh at every change of page and of the window's size, but their pictures are not fetched again: `album` in `card.ts` asks for each once and keeps it while the pool lives. A card must not load a picture of its own, or it loses it whenever the server cannot answer. The lettering drawn for each card is kept there too, as a texture only: its canvas is emptied once the graphics card has the picture, so a change to it is drawn again from the start (`drawn` in `card.ts`).
- Three.js drops a compiled program with the last material that uses it, and compiling it again holds the page up. So the cards' slabs and the liquid's materials are never thrown away while the pool lives: `deal` puts slabs aside and dresses them as the next cards, and `fit` in `bath.ts` starts the liquid afresh with the same materials.
- A pool that loses its drawing context stops for good. The plain cards come back and stay until the page is loaded again, so nothing is ever sent to a restored context.
- A card out of view is not drawn. Its pictures are sent to the graphics card ahead of time, one a frame (`send` in `table.ts`), so that scrolling to it does not stop the page.
- Lettering is sized from each link's width, the pool's pixel ratio and how much a card grows when a game opens. Round up to a multiple of 40 pixels so the 400 by 570 proportions are exact, never past 1200. Resize the print after the window settles, one card at a time in `send`, and dispose of the old storage before changing a texture's dimensions.
- A deploy takes away the script's address, the chunks it names and any picture a game has moved, while a tab opened before it goes on running the old script. So at each change of page `App` asks whether its own script is still served (`KeepCurrent`), and loads the page afresh if it is not.
- The home page is one list of every game, newest first, in two rows (`Shelf.ts`): the modern games large, and the classic ones smaller under them, with their quieter cards. No word on the site names them as classics.
- The pool is live on the page of cards (`.stage.live`) and blurred and paused behind everything else (`.stage.quiet`).
- While its window is not in front the pool rests (`rest` in `table.ts`): nothing is drawn unless the page has changed (a scroll, a new size, a picture that arrives), and then one frame in which no time has passed. `document.hasFocus()` decides, and it is true while a game in the page has the focus. Anything the visitor does to the page keeps the pool moving for a few seconds whatever the browser says, so a new way of touching the page must count there too. A phone or a tablet never rests this way: what is on its screen is in use, and its browser may not say that a page has the focus before it is touched.
- The cards follow their links by reading the scroll position every frame. While its address bar moves, Safari on an iPhone gives that position only ten times a second, unless the page has a scroll-driven animation that it must work out itself. The `follow` animation on `.pool` in `styles.css` is there for that alone. Without it the cards stutter down the page.
- A game runs in an iframe from its own address. The four classic games were made at a fixed size, so their frame is scaled to fit (`size` in their `game.json`). The frame needs no `allow` for sound, full screen or gamepads, because a page from the site's own address already has them, and Firefox warns in its console about each name it does not know. Only a game whose build listens for `unload` (`unloads` in `build/catalog.ts`) gets that one, for Chrome.
- An expanded game fills the browser's window under a thin bar that holds the title row, on a desktop as on a phone. The site never asks for the browser's own full screen. The frame stays the same element, which only its page's `.focus` class resizes: moving or reloading it would restart the game. Nothing of the site's lies over the game, because games keep their scores and buttons in every corner. The keys stay with the game, Escape included, because games use it to pause and to close menus, and the site cannot tell when one has.
- On a phone held sideways Safari keeps the window clear of the notch and the home indicator (there is no `viewport-fit=cover`), so an expanded game stops there and the strips beside it are dark.
- An article's text is its own chunk, loaded only for the article opened. The build renders it into the page's HTML.
- iPhone Safari draws the page behind its status bar and its bottom bar, wherever the document reaches, but lays a fixed box out between them. So on an iPhone alone (`@supports (-webkit-touch-callout:none)`, at the end of `styles.css`) the pool's canvas is taller than the window by `--over` above and below. `table.ts` sizes the liquid and the camera by the window (`view`), not by the canvas, and cuts the cards off at the window's top; a panel scrolled up there goes under a lid that hangs above the header (`.quiet .head::before`). Do not make anything follow the scroll to do this: on an iPhone it arrives late, and text shows behind the clock during a fast scroll. The canvas must not change size as the address bar moves: its height is `100lvh` plus a constant.
- Safari colors its bars after a fixed box at the window's edges, the innermost one, and keeps the color for as long as that element is in the page and is not hidden (`fixedContainerEdges` in WebKit's `LocalFrameView.cpp`, `updateFixedContainerEdges` in `Page.cpp`). Anything of the kind must leave the page or be hidden when it is done with. On a game's page those boxes are `.gamebar` above and `.monitor` below. They can never leave, because the game's frame and the way back are in them, so each has `visibility:hidden` whenever the game is not expanded, and what is in it `visibility:visible`.

## Rules

- **Every old address keeps working.** Do not change a route, a post's date or file name, a heading's anchor rule (`components/Prose.ts`) or the feed's IDs (`feed.ts`) without checking what linked to it.
- **Every address needs a file.** A new route must be added to `prerender` in `src/entry.server.ts`, or it will 404 on Cloudflare while working in `npm run dev`.
- **The games are not here.** Edit them in `../games/<slug>/`. `public/play` and `public/games` are copies that Git ignores.
- **Nothing about one game is here either.** How a game looks belongs to the game: its `game.json` and the pictures that names, as the README at the root lists. No file under `src/` or `public/` may name a game by its slug or title, except `public/_redirects`, for the addresses a game used to have. If a game needs something the site cannot yet read, add a key to `game.json`, to `build/catalog.ts` and to `../.github/check-games.mjs`.
- **Nothing is invented.** Dates, descriptions and controls come from each game's `game.json`. The site does not explain how a game is played: the game does.
- `bath.ts` and the shaders in `card.ts` and `table.ts` are the approved design's code. Change how they are wired, not how they look, unless the look is the task.
- **An edge in a card's shader is drawn by coverage.** Use `over()` with the edge's own `grade()`, never a plain test such as `frame<1.5`. The renderer smooths the outlines of shapes, not what a shader decides, so a tested edge is stepped and a line thinner than a pixel breaks into dashes as the card tilts.
- On a screen with more than 2 pixels to a CSS pixel (a phone), the cards are drawn at the screen's own pixels, up to 3. Other screens use up to 1.8. `pace` in `table.ts` puts the cards back to 1.8 on a device that cannot keep its frame rate. The liquid is drawn at up to one pixel per CSS pixel and stretched under the cards.
- Only the outlines need smoothing, not the whole canvas. The face and bevel extend about a pixel past the outline to give the shaders room to blend. Even edge-on, the bevel covers the part of a pixel within 1.5 units of the slab's rounded core. The nearest point on a viewing ray is where the offset from that convex core stops pointing against the ray. Twelve halvings of a span longer than the card's diagonal find it within 0.18 units. The camera underneath sees the original geometry for the shadow.
- A diagonal drag can put the corner of a classic card over the face beside it. Draw the raised group last so its edge blends with the face behind it. The bevel must write depth wherever it covers a pixel, but its extra pixel for blending must not hide its own face: take that thickness back out along the viewing ray for depth alone.
- Markdown is CommonMark without raw HTML. A new kind of block is an island: add its schema in `domain/article.ts` and its view in `components/Prose.ts`.

## Checks

```sh
npm run check        # types
npm run build        # everything, as the Website workflow does
npm run check:tab    # on the build: an open tab keeps its cards' pictures, across pages and a deploy
npx wrangler dev     # the built site, as Cloudflare serves it
```

There are no unit tests. `check:tab` drives Google Chrome through the built site and is run by the Website workflow before anything is uploaded. Check a change in a browser at desktop and phone width: the home page, a card through to its game, a classic game, the blog, a post, and an address that does not exist.

No emulation shows Safari's bars or what lies behind them: a change to how the page meets them is checked in iOS Safari itself.

Check a change to `liquid/` at 3 pixels to a CSS pixel as well (Playwright's iPhone profile in WebKit), zoomed in on a card's corner and on the frame around its art while it bobs. Thin lines show their faults there and not at 1 or 2.

## Deployment

The Website workflow (`../.github/workflows/site.yml`) builds the site and uploads it with Wrangler. A pull request is only built. A merge to main that touches `site/` or `games/` goes live. A manual run on a branch uploads a preview and prints its address.
