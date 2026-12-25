# Downbeat Live

A tank rhythm fight for a phone or a keyboard. Open `downbeat-live.html`: it is the whole game in one file, with no server and no network. It needs WebGL.

Two pads and nothing else. On every 1 either pad may lead: the left one (Q) starts the attack groove, the right one (W) the guard groove, and you stay in it until you lead with the other. A crash lands on a 1 after a four-beat windup; leading with the guard stops it. When the light is yours, both pads together on the marked 1 play a fill, which leaves you open unless the healer's dome is up. On any other 1 both pads together choose nothing: the groove stays as it was and nothing is blocked. The song is 24 bars, or a 12-bar warm-up, and the boss falls only on its last 1. If his health runs out sooner he stays down, throws no more crashes, and the band goes to the last phrase at the next boundary. If the song runs out first, he gets away. The marks under his health are the phrases, and they fill as the song goes.

Notes with a dashed rim are only played by one of the two grooves. They turn solid or fade when you lead, and tapping one that has just faded costs nothing.

## Work on it

```sh
pnpm --filter downbeat-live build         # writes downbeat-live.html; commit it
pnpm --filter downbeat-live test          # rules, without a browser
pnpm --filter downbeat-live test:browser  # needs Chromium; CHROMIUM_BIN picks one
```

| Where                           | What                                                     |
| ------------------------------- | -------------------------------------------------------- |
| `src/core.ts`                   | The rules. No audio, no graphics, same result every time |
| `src/data/`                     | Every number, and which phrases crash                    |
| `src/contract.ts`               | The snapshot and events the kits read                    |
| `src/transport.ts`              | The one clock, taken from what the speaker is playing    |
| `src/lane.ts`, `src/pads.ts`    | The score, the pads and the answer to each touch         |
| `src/stage/`, `src/percussion/` | The art and sound kits, built elsewhere                  |

## Playtest from a script

```js
await playtest.reset({ seed: 42, kit: "mace", boss: "moth", tempo: 96, form: 24 });
playtest.step(3000); // ms. Silent, and nothing moves in between
playtest.press("w");
playtest.state(); // snapshot, layout, presses, events and cues, in ms from the count-in
```

`cues` says when each crash and ward was first on screen, and when its 1 opened and closed. Pass `lesson: true` for the first minute, `welcome: true` for a song whose first fill is safe, or `manual: false` to run in real time. `playtest.timing()` gives script time and time between frames during live play.
