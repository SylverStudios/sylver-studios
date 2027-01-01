# Downbeat Training

A training room for Downbeat, where the Groove is played: you and the beat. A straw dummy, two
buttons and combos to mix. There is no boss, no health and nothing to lose. Open `downbeat-training.html`; it is the whole game in one file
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

## What playing well brings

Three things, each with its own look and sound.

**Time brings in the music.** The drums always play. Bass, then chords, then melody come in on bar
lines as you keep playing in time, and the room lights with them: floor, shafts from above, drifting
motes. A bar is judged when it is over:

| A bar                                                            | The groove  |
| ---------------------------------------------------------------- | ----------- |
| clean: two good presses or a finished combo, and not sloppy      | +1, up to 6 |
| sloppy: two or more presses missed, and they are a third or more | -2          |
| quiet, the first in a row                                        | stays       |
| quiet, each one after that                                       | -1          |

At 1 the bass is in, at 3 the chords, at 5 the melody. So five clean bars reach the full song, one
slip costs nothing, and each sloppy bar takes exactly one layer.

**Order.** Some combos set up others. The one set up glows gold in the lane while the first is being
finished, and played straight after it lands a second, gold hit.

| Fighter | Sets up                   | What follows hits for |
| ------- | ------------------------- | --------------------- |
| Tank    | Block → Shield Bang       | 1 more (basic)        |
| Tank    | Shield Bang → Late Finish | 1.5 more (basic)      |
| Tank    | Rattle → March            | 3 more                |
| Archer  | Shot → Twin Shot          | 0.75 more (basic)     |
| Archer  | Twin Shot → Volley        | 2 more                |
| Archer  | Snap → Flurry             | 1 more                |

A Wall counts as a Block, and a Late Finish still only comes after a Shield Bang.

**Combination.** Every change from one combo to the next among your last four is a step of bonus, up
to three, each adding a quarter to the damage. Gems in the combos' colours circle the fighter and each
finished combo throws them off the target. Repeating one lets the bonus settle back to nothing, as does
two bars without a combo. It never goes below that.

## Menu

**Learn** teaches one idea at a time at 80 BPM. **Play** is free play at 80, 96 or 116 BPM, with the
basic combos (one star) or all of them (three stars). Free play opens with one bar that shows and plays
a pattern (the shield bang, or the shot), then counts 4 3 2 1; the tutorial only counts.

On screen: one lane scrolls towards the white line, and each note's picture, shape and colour say
which button it is (teal and angular for F, gold and round for J). A hold is a bar along the lane, and
a hit during it sits on the bar. Dashed outlines show where a press would go on a combo; one that is
half of each shape means either button, and a gold halo means it has been set up. A finished combo
leaves its stretch of lane in its own colour. There are no damage numbers or beat numbers: a bigger hit
looks bigger. The list button, top right, shows every combo you have by name, drawn the same way, with
its colour and, where one sets it up, that one's colour and an arrow. The music carries on while it is
open, and Escape or a tap on the list closes it.

## Sound

Each environment's song is played on the main game's synthesized kit. Each layer has its own volume,
set on a bar line, so nothing is scheduled differently when one comes or goes. The player's own noises are made in code in
[`src/groove/instruments.ts`](src/groove/instruments.ts): a wood tap for the nock, a plucked string and a light bow
release for the shot, soft drums and light metal for the tank. They are short, sit under the groove and
never repeat exactly. The pitched ones follow the chord of the bar, so good playing makes a small tune.
A finished combo adds only a soft bell, or a brushed cymbal after a fill; the payoff is mostly seen.

## Combos

Steps are half beats. `x` is a press, `=` keeps holding, `.` is nothing. Four steps are half a bar,
starting on beat 1 or beat 3; eight are a whole bar.

| Tank        |          | F           | J           | Damage | Notes                            |
| ----------- | -------- | ----------- | ----------- | ------ | -------------------------------- |
| Strike      | basic    |             | `x.x.`      | 1 each | on any beat                      |
| Shield bang | basic    | `x==.`      | `..x.`      | 2      | hold on 1, attack on 2           |
| Late finish | basic    |             | `.xx.`      | 3.5    | after a bang on 1-2: "3 &" and 4 |
| Block       | basic    | `x===`      |             | 0      | half a bar                       |
| Wall        | basic    | `x=== ====` |             | 0      | a whole bar                      |
| Rattle      | advanced |             | `xxx.`      | 3      | 1 & 2                            |
| Double bang | advanced | `x==.`      | `..xx`      | 3.5    | a bang, and again on "&"         |
| March       | advanced |             | `x.x. xxx.` | 7      | crash                            |
| Anvil       | advanced | `.... x==.` | `x.x. ..x.` | 6      | two attacks, then a bang; crash  |

| Archer    |          | F           | J           | Damage | Notes                                |
| --------- | -------- | ----------- | ----------- | ------ | ------------------------------------ |
| Shot      | basic    | `x...`      | `..x.`      | 1      | nock on 1, shoot on 2                |
| Twin Shot | basic    | `xx..`      | `..x.`      | 1.5    | two arrows, 0.75 each                |
| Snap      | advanced | `x...`      | `.x..`      | 1      | shoot on the "&"                     |
| Flurry    | advanced | `x.x.`      | `.x.x`      | 2.5    | nock, shoot, nock, shoot             |
| Volley    | advanced | `xx.. ....` | `.... x.x.` | 4.5    | nock two, loose on 3 and on 4; crash |
| Longbow   | advanced | `x=== ===.` | `.... ..x.` | 4      | hold the draw to 4; crash            |

## Environments

The Groove knows nothing about the dummy. A place to play it is one
[`Environment`](src/environment.ts): the backdrop, the target (its picture, how it takes a hit, and
where it goes on each beat), the song and its three tempos, anything drawn on set beats, and the colours
the room lights up in. [`src/environments/`](src/environments) has two: the training yard with the dummy,
and a night yard with a hopping lantern, which is there to prove the point and is not in the menu
(`training.start({ environment: "lantern" })`, or pass it to `createApp` in `src/main.ts`). Songs are
plain data in [`songs.ts`](src/environments/songs.ts).

## Change a combo

Everything above is one entry in [`src/combos.ts`](src/combos.ts): the two rows, one damage and one
sound for each `x`, and whether it is advanced, follows another combo or ends on a crash. Add or edit
an entry, build, and it is in the list, has ghosts and is recognised. The tests play every entry as
written. What sets up what is the `LINKS` list in the same file.
The tutorial's steps are in [`src/lesson.ts`](src/lesson.ts). Update the tables here too.

## What it borrows

From `../downbeat-live/`: the sound clock, the synthesized drums and backing
voices, the icons, and the tank, archer, arena and effect art (lifted out of its stage kit by
`build.ts`). The arrow icons are drawn in `src/art.ts`, each target in its environment.

## What it shares

[`src/groove/`](src/groove) is used here and by Downbeat Live's fight: the one-row lane, the list of
named combos, the opening pattern and count, and the player's sounds. The rules of the layers and the
mix (`rewards.ts`) and what a song plays (`band.ts`) are there too, though only this room uses them. It is handed combos, buttons and
pictures and knows nothing about either game's rules. Drawing goes through a small brush, so a canvas
and Pixi both take it. Downbeat Live also carries this whole room inside its page (`bundle.ts`).

## Music guide

[`music-guide/downbeat-music.html`](music-guide/downbeat-music.html) is a page to send to someone who
will write music for the Groove. It opens from disk on its own, plays the loop with the game's song,
rules and sounds, and lets them try their own files against it. `build` writes it from
[`music-guide/`](music-guide), so it follows the game. What is planned for the music, and what is only
suggested, is written in [`music-guide/index.html`](music-guide/index.html).

## Build and test

From the repo root:

```sh
pnpm install
pnpm --filter downbeat-training build         # writes downbeat-training.html
pnpm --filter downbeat-training test          # combos, rewards and the tutorial, without a browser
pnpm --filter downbeat-training test:browser  # Chromium, on a clock the test moves; set CHROMIUM_BIN
```
