# Downbeat Training

A training room for Downbeat: a straw dummy, a groove, two buttons, and combos to mix. There is no
boss, no health and nothing to lose. Open `downbeat-training.html`; it is the whole game in one file
and runs offline, from disk or in a sandboxed frame.

## How to play

**F** and **J** on a keyboard, the two big pads on a phone. Escape, or the house, goes back to the
start.

- **Tank:** F holds the shield, J attacks. An attack on any beat (1 2 3 4) does 1 damage.
- **Archer:** F nocks an arrow, J shoots. A third arrow on the string, or a nock on an "&" that no
  combo asks for, spills them all; she is back on the next half bar.

Combos are half a bar long, so any two halves make a bar, and they chain for as long as you like.
Nothing is chosen beforehand: the game reads what you pressed and when. A press counts up to a
quarter of a beat early or late, and is perfect within a tenth.

**Learn** teaches one idea at a time at 80 BPM. **Play** is free play at 80, 96 or 116 BPM, with the
basic combos (one star) or all of them (three stars).

On screen: the lane scrolls towards the white line, dashed outlines show where a press would go on a
combo, and each card above is one combo drawn as its rhythm (teal F on top, gold J below, a star for
a cymbal crash).

## Combos

Steps are half beats. `x` is a press, `=` keeps holding, `.` is nothing. Four steps are half a bar,
starting on beat 1 or beat 3; eight are a whole bar.

| Tank        |          | F           | J           | Damage | Notes                            |
| ----------- | -------- | ----------- | ----------- | ------ | -------------------------------- |
| Attack      | basic    |             | `x.x.`      | 1 each | on any beat                      |
| Shield bang | basic    | `x==.`      | `..x.`      | 2      | hold on 1, attack on 2           |
| Late finish | basic    |             | `.xx.`      | 3.5    | after a bang on 1-2: "3 &" and 4 |
| Block       | basic    | `x===`      |             | 0      | half a bar                       |
| Wall        | basic    | `x=== ====` |             | 0      | a whole bar                      |
| Rattle      | advanced |             | `xxx.`      | 3      | 1 & 2                            |
| Double bang | advanced | `x==.`      | `..xx`      | 3.5    | a bang, and again on "&"         |
| March       | advanced |             | `x.x. xxx.` | 7      | crash                            |
| Anvil       | advanced | `.... x==.` | `x.x. ..x.` | 6      | two attacks, then a bang; crash  |

| Archer  |          | F           | J           | Damage | Notes                                |
| ------- | -------- | ----------- | ----------- | ------ | ------------------------------------ |
| Shot    | basic    | `x...`      | `..x.`      | 1      | nock on 1, shoot on 2                |
| Twin    | basic    | `xx..`      | `..x.`      | 1.5    | two arrows, 0.75 each                |
| Snap    | advanced | `x...`      | `.x..`      | 1      | shoot on the "&"                     |
| Flurry  | advanced | `x.x.`      | `.x.x`      | 2.5    | nock, shoot, nock, shoot             |
| Volley  | advanced | `xx.. ....` | `.... x.x.` | 4.5    | nock two, loose on 3 and on 4; crash |
| Longbow | advanced | `x=== ===.` | `.... ..x.` | 4      | hold the draw to 4; crash            |

## Change a combo

Everything above is one entry in [`src/combos.ts`](src/combos.ts): the two rows, one damage and one
sound for each `x`, and whether it is advanced, follows another combo or ends on a crash. Add or edit
an entry, build, and it has a card, ghosts and recognition. The tests play every entry as written.
The tutorial's steps are in [`src/lesson.ts`](src/lesson.ts). Update the tables here too.

## What it borrows

From `../downbeat-live/`, without changing it: the sound clock, the synthesized drums and backing
grids, the icons, and the tank, archer, arena and effect art (lifted out of its stage kit by
`build.ts`). The dummy and the arrow icons are drawn in `src/art.ts`.

## Build and test

From the repo root:

```sh
pnpm install
pnpm --filter downbeat-training build         # writes downbeat-training.html
pnpm --filter downbeat-training test          # combos and the tutorial, without a browser
pnpm --filter downbeat-training test:browser  # Chromium, on a clock the test moves; set CHROMIUM_BIN
```
