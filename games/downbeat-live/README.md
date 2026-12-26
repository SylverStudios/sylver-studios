# Downbeat Live

Open `downbeat-live.html` in a WebGL browser. It is the whole game in one file and runs offline. `downbeat-live-grooves.html` is the previous game, kept for comparison.

## Names

- **The Groove** is you and the beat: the training room.
- **The Fight** is you against enemies: the boss fight.
- **The Band** is several people affecting each other.

**Training** on the start screen opens the Groove inside this page, and the house there brings you back.

## Who plays

Pick on the start screen: the **tank**, the **healer**, or both. The bot plays whichever of the two you leave, and the archer is always a bot.

| At the keys             | Guard / hold | Light | Heavy |
| ----------------------- | ------------ | ----- | ----- |
| Either character, alone | F            | J     | K     |
| Two: tank (left, gold)  | F            | D     | S     |
| Two: healer (right)     | J            | K     | L     |

Two players share one keyboard. On a phone, one person plays either character. Each person sees their own notes, and a teammate shows as a strip of bar types.

## The screen and sound

A fight opens with one bar of your character's first combo, shown and played, then counts 4 3 2 1 into the first beat. Presses during that bar count for nothing.

Each player has one lane row. A note's picture, shape and colour say which button it is, a held guard is a bar with its hits on top, and the openings of a 1 sit side by side over the row. The button under pause lists your combos by name while the fight carries on.

The lane, the list, the opening and the player's sounds are the training room's, in [`../downbeat-training/src/groove/`](../downbeat-training/src/groove). Strokes are short and soft and sit inside the band; the boss's warnings are the percussion kit's, as before.

## How to play the tank

Hold **Guard**; tap **Light** and **Heavy**. On a phone, use the three pads and the pause button. On a keyboard, Escape pauses; use Resume to pick up the beat again.

The first press on beat **1** picks the combo: Light for offence, Guard for defence, Heavy for a ready solo. If you miss the 1, you lose that note and keep the last offence or defence combo. Hold Guard while tapping Light to land a **bang**; lift and press Guard again for the next hold. A stray Light or Heavy closes that pad for one beat. Guard never closes, and trying a bang without Guard doesn't close Light.

- **Stacks:** Two bangs make a stack, at most one per bar. Only the first two bangs in a bar count, and a lone bang carries over. Keep up to three stacks; each lasts eight bars.
- **Crashes:** The boss winds up for four beats and lands on a 1. Each stack stops one pip automatically, even in offence or a solo. Each unblocked pip costs 27 party health. The healer mends the party after a crash. When the healer's dome is up (the last two bars of marked phrases), it stops the whole crash without spending stacks.
- **Archer:** In the archer's support bar, offence and solo hit 50% harder.
- **Solo:** Finish four clean offence or defence bars. A ready solo lasts until you take it with Heavy on a 1 that has room for both bars.

Pick 80, 96 or 116 BPM and a 12- or 24-bar song. The boss only falls on the last 1. If its health runs out early, it stops throwing crashes and the band skips to the last phrase at the next phrase boundary. If the party's health runs out, you lose; if the boss is still standing at the end, it gets away.

The first minute teaches offence, then defence, and ends once a stack has stopped a crash.

## How to play the healer

The same rule: the first press on a **1** picks the combo. A miss on the 1 keeps her last Mend or Ward.

| Bells | Opens with | Bar 1               | Bar 2           | What it does                       |
| ----- | ---------- | ------------------- | --------------- | ---------------------------------- |
| Mend  | Light      | 1 L, 2& L, 3& L     | —               | Heals the party and chips the boss |
| Ward  | Guard      | 1 G (3), 2& B, 3& B | —               | Stops 1 pip of the next crash      |
| Dome  | Heavy      | 1 H, 2& L, 3& L     | 1 L, 2& L, 3& H | Stops the whole next crash         |

- **Wards** need both bangs; a lone one carries over. A ward joins the tank's stacks, so a crash that needs 3 can be met by 2 stacks and a ward. It is used before a stack, and it is gone after the next crash whether used or not.
- **Dome:** finish four clean bars, then press Heavy on a 1. It stays up until a crash breaks it, and the next one is not worked towards while it stands.
- A person's healer gets no free domes, and nothing mends the party after a crash except her Mend.

The bot tank shows his next bars a bar early. Before each crash he takes every pip (1 time in 4), one pip (about 3 in 10) or none (the rest), and he sometimes misses. Gold outlined pips are the ones he means to stop. With the healer alone at the keys, the boss has 35% more health.

Her first minute teaches Mend, then Ward, and ends once a ward has stopped a crash.

## Combos

`&` is halfway to the next beat. G holds Guard for the number of beats in parentheses; L taps Light, H taps Heavy, and B is a Light bang with Guard held.

| Sword and shield (`shield`) | Bar 1                              | Bar 2              |
| --------------------------- | ---------------------------------- | ------------------ |
| Offence                     | 1 L, 2 L, 3 L, 4 H                 | —                  |
| Defence                     | 1 G (1½), 2 B, 3 G (1¾), 4 B, 4& B | —                  |
| Solo                        | 1 H, 2 L, 3 L, 4 H                 | 1 L, 2 L, 3 L, 4 H |

| Twin maces (`mace`) | Bar 1                              | Bar 2               |
| ------------------- | ---------------------------------- | ------------------- |
| Offence             | 1 L, 2& L, 3 L, 4 H                | —                   |
| Defence             | 1 G (1¾), 2 B, 2& B, 3 G (1½), 4 B | —                   |
| Solo                | 1 H, 2& L, 3 L, 4 H                | 1 L, 2& L, 3 L, 4 H |

## Build and test

From the repo root:

```sh
pnpm install
pnpm --filter downbeat-live build         # writes downbeat-live.html
pnpm --filter downbeat-live test          # rules, without a browser
pnpm --filter downbeat-live test:browser  # Chromium; set CHROMIUM_BIN if needed
```
