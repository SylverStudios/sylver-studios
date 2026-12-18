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
node downbeat/build.mjs
node --test downbeat/core.test.mjs downbeat/browser.test.mjs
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
