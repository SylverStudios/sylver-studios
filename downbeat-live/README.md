# Downbeat Live

Open `downbeat-live.html` in a WebGL browser. It is the whole game in one file and runs offline. `downbeat-live-grooves.html` is the previous game, kept for comparison.

## How to play

Hold **Guard** (F); tap **Light** (J) and **Heavy** (K). On a phone, use the three pads and the pause button. On a keyboard, Escape pauses; use Resume to pick up the beat again.

The first press on beat **1** picks the combo: Light for offence, Guard for defence, Heavy for a ready solo. If you miss the 1, you lose that note and keep the last offence or defence combo. Hold Guard while tapping Light to land a **bang**; lift and press Guard again for the next hold. A stray Light or Heavy closes that pad for one beat. Guard never closes, and trying a bang without Guard doesn't close Light.

- **Stacks:** Two bangs make a stack, at most one per bar. Only the first two bangs in a bar count, and a lone bang carries over. Keep up to three stacks; each lasts eight bars.
- **Crashes:** The boss winds up for four beats and lands on a 1. Each stack stops one pip automatically, even in offence or a solo. Each unblocked pip costs 27 party health. The healer mends the party after a crash. When the healer's dome is up (the last two bars of marked phrases), it stops the whole crash without spending stacks.
- **Archer:** In the archer's support bar, offence and solo hit 50% harder.
- **Solo:** Finish four clean offence or defence bars. A ready solo lasts until you take it with Heavy on a 1 that has room for both bars.

Pick 80, 96 or 116 BPM and a 12- or 24-bar song. The boss only falls on the last 1. If its health runs out early, it stops throwing crashes and the band skips to the last phrase at the next phrase boundary. If the party's health runs out, you lose; if the boss is still standing at the end, it gets away.

The first minute teaches offence, then defence, and ends once a stack has stopped a crash. The combo list sits on screen until offence and defence have each been finished cleanly three times and the solo once, then thins to the combo in hand.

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
