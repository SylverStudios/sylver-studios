# The trailer

Films the real game and cuts it together. Nothing here ships with the game.

```sh
pnpm build                         # films what is in dist
node trailer/capture.mjs           # every shot, or name the ones to film again
node trailer/cut.mjs               # trailer.mp4 and contact-sheet.png

node trailer/capture.mjs --tall    # the same shots in the phone's layout
node trailer/cut.mjs vertical      # vertical.mp4
```

Run them from `packages/tmm-2`. They need Chromium (`CHROMIUM_BIN`) and an ffmpeg with x264 (`FFMPEG_BIN`), and write to `~/tmm2-trailer` unless `TRAILER_WORK` says otherwise.

To put an address on the last card, cut again with it. The letters come from the game's own font, which has capitals, digits and common punctuation:

```sh
TRAILER_URL=EXAMPLE.COM node trailer/cut.mjs
```

- `shots.mjs` is what is filmed: a save to open on, the line he says, and who presses what when.
- `edit.mjs` is the edit: which part of which shot, for how long, under which music.
- `page.js` runs in the page. It replaces the game's clock, so that a slow machine still films every frame, and renders its sound in step on three tracks: voice, music and effects.
- `cut.mjs` draws the title cards, mixes the sound (`sound.mjs`) and encodes. The picture is blown up exactly three times, so every pixel stays square.

His lines are the game's own recordings, played whole. A shot chooses which of them he says, never what he says. All but two say a line the game has for that moment: Mar-a-Lago borrows one from the documents case, and the map of his name borrows the one for naming a single thing. The words on our own cards are ours.
