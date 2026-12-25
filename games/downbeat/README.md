# Downbeat

Open `downbeat.html` directly in a modern browser. It is the complete game: no server, installation, network, login, or additional files. Click **Enter on the one** to start and unlock browser audio. The cue stays readable with sound off.

| Role   | Spare-beat strike | Role answer |
| ------ | ----------------- | ----------- |
| Tank   | Q                 | W · Parry   |
| Healer | F · Echo / strike | G · Rescue  |
| Archer | O                 | P · Break   |

Play solo as any role, share one keyboard with one or two friends, or use the on-screen buttons on a touch display. Only assigned players have live keys. Follow the opening count: the hollow key at the destination means **Wait**; the solid key means **Tap**. A parry gives the Healer an F echo at the boss, which strengthens the Archer’s break. If the parry misses, the Healer gets G at the injured ally instead. A completed relay reveals a spare-beat strike.

Two consecutive completed relays, each with a human Perfect on a role answer, earn a three-note solo on the same strike key. Iron plays dependable dotted eighths; Glass plays quicker eighths and rewards exact strikes. Both bosses develop their timing through three movements. The Bellwether alternates targets on a heavy march; the Velvet Moth shifts its replies onto offbeats. Escape returns to setup.

### Build and verify

```sh
node games/downbeat/build.mjs
node --test games/downbeat/core.test.mjs games/downbeat/browser.test.mjs
```

The build needs Node only. The browser test uses locally installed Chromium (`CHROMIUM_BIN` overrides the executable) and opens the export via `file://` with the network disabled. It checks physical input, manual reset, and actual cue scheduling against the Web Audio downbeat. Set `DOWNBEAT_SCREENSHOTS` to a temporary output directory to capture evidence.

### Deterministic playtest

```js
playtest.reset({ seed: 42, humans: 1, manual: true });
playtest.step(1900);
playtest.press("w");
playtest.step(200);
playtest.state();
```

Manual mode advances only on `step(ms)` and uses the live judge without sound. `state()` returns stage time, HP, player assignments and tallies, current cues, and cumulative events. `observation` summarizes just the visible cue; the wider snapshot, including cue deadlines, is for privileged verification rather than a blind playtest. Reset accepts `role: 'tank' | 'healer' | 'archer'`, `boss: 'gate' | 'moth'`, and `weapon: 'steady' | 'bright'`.

At 116 BPM, one beat is approximately 517 ms. The live judge accepts a matching key from 185 ms before contact up to, but not including, 180 ms after. Early presses lock once and land on contact. Late presses lock immediately and snap forward to a subdivision before the next cue. A just-expired press shows **Late** without undoing the outcome. The engine queues partner responses under the same timing rules.

An early tap leaves the key hollow and reinforces **Wait**. A single stray tap is harmless; repeated guesses hold **Wait** until you leave a short gap and watch for the next cue. A matching accepted tap shows a check and **Locked** until its musical resolution.

Switching tabs pauses the fight. On return, two pickup ticks play while the arena is still paused, then the score continues on the same eighth-note grid. With sound off, the two pickup lights provide the same warning.

`night-sprites.js` is the project’s original pixel kit (SLOP-39); `night-score.js` is its original Web Audio score (SLOP-40). The export inlines both.

### Tank percussion study

Open [tank/tank.html](tank/tank.html) directly for the separate tank-only experiment. The original game above is still available. The Cantor and Archer are bots in the study; no extra player inputs are needed.

| Kit            | Q             | W               | Repeating phrase after beat 1       |
| -------------- | ------------- | --------------- | ----------------------------------- |
| Sword & Shield | Sword thump   | Shield rim      | 2 W · 3 Q · 4 W                     |
| Twin Maces     | Left low mace | Right high mace | 2 W · 2& Q · rest on 3 · 4 Q · 4& W |

- **Beat 1:** choose **Q Press** for double strike damage or **W Brace** for 75% less incoming damage until the next bar. Missing 1 leaves neither stance but does not affect later notes.
- **Battle calls:** the lower strip shows the next bar's notes and events before the boundary. The Cantor buffs on 2 and the Archer exposes the boss on 4. On a charge, dashed **Q Break** can replace **W** on 2, cancel the blow and expose the boss. Break cools down for one full bar; the regular W is still playable. On a slam, brace ahead of the contact beat. The charge begins at its marked beat; damage waits briefly for the late input window to close.
- **Hear & try groove** loops the selected kit over the original ensemble with a quiet guide part. Q/W also audition the individual timbres in setup. Esc returns to setup; the pads below the score duplicate the keys.

```sh
node games/downbeat/tank/build.mjs
node --test games/downbeat/tank/core.test.mjs games/downbeat/tank/browser.test.mjs
```

The browser test accepts `CHROMIUM_BIN` and optionally `DOWNBEAT_TANK_SCREENSHOTS`.

### Rolling revision

Open [tank/tank-rolling.html](tank/tank-rolling.html) offline. The previous fixed-score `tank.html` remains separate. Pick a speed before battle or rehearsal: **80 BPM** (default), **96 BPM**, or **116 BPM**. The score rolls toward a fixed line and keeps an entire upcoming bar visible.

| Key           | Action                                                                                                                                                           |
| ------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Q / W         | Play the shown hand. The ordinary Q on beat 1 never changes stance. Sword & Shield: sword/rim. Twin Maces: low left/high right.                                  |
| E             | Instead of Q on beat 1, switch to the indicated Attack or Brace stance. It stays active until switched again.                                                    |
| R             | Instead of Q on beat 1, play the previewed fill. It trades cover for ×3 damage, automatically returns to your stance after one bar, and cools for two full bars. |
| Dashed Q on 2 | Instead of W during a charge, interrupt and expose the boss.                                                                                                     |
| Esc           | Return to setup.                                                                                                                                                 |

Attack and Brace still mean ×2 strike damage and 75% cover respectively. A cymbal marks E/R and the hats and supporting drums change with the state. Missing the one or an optional activation leaves the later notes and clock intact.

```sh
node games/downbeat/tank/rolling/build.mjs
node --test games/downbeat/tank/rolling/core.test.mjs games/downbeat/tank/rolling/browser.test.mjs
```

Set `DOWNBEAT_ROLLING_SCREENSHOTS` to a scratch output folder for desktop and phone captures.

### Phone touch export

Open [tank/tank-mobile.html](tank/tank-mobile.html) in a script-capable browser or the private Capy HTML viewer. It contains the same rolling game and score, with left/right thumb pads that play on touch-down. The nearby dashed E/R pads are optional replacements for beat 1. Setup, rehearsal, battle, pause, resume, and restart all work by touch; rotation pauses rather than costing a note. The desktop and first tank downloads remain separate.

```sh
node games/downbeat/tank/rolling/build.mjs --mobile
node --test games/downbeat/tank/rolling/touch.test.mjs
```

`DOWNBEAT_TOUCH_SCREENSHOTS` collects portrait, landscape, and sandbox captures. The test uses Chromium touch emulation, not native iOS Safari or an Android handset. A phone's file preview may not execute HTML; use a browser or the private attachment viewer.
