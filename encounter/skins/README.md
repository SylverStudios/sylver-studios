# Encounter skins · author contract v1

A skin is data, not a game mode. The reducer owns inputs, the clock, attack windows, RNG (if used), bot decisions, health, scores, and the score's beat grid. The presenter reads snapshots and events. Switching changes only the presenter; it must not restart a run, move a beat, replay a sound, recalculate a countdown, or change who owns a lane.

## Author a pack

Add `encounter/skins/<id>/skin.json` and its local portrait SVGs. Use a unique lowercase kebab-case `id` matching the folder and copy the fantasy pack as a starting point. Run `node encounter/build.mjs` from the repository root. The build validates and embeds each pack into `trio.html`; no combat registrations or hooks are needed. Double-click `trio.html` to play.

| Key | Value |
| --- | --- |
| `version`, `id`, `label`, `title`, `victory` | `1`, stable ID, picker label, encounter title, victory heading |
| `palette` | Six-digit hex colors for `backdrop`, `surface`, `text`, `muted`, `accent`, `tank`, `support`, `striker`. Backgrounds are dark (relative luminance ≤ 0.10); each foreground must contrast at least 4.5:1 against both. The host owns warning colors, focus, and timing markers. |
| `enemies` | `scout` and `boss`, each with a `name`, `cast`, and local `portrait` filename |
| `roles` | `tank`, `support`, and `striker` portraits. The plain-language role names stay constant. |
| `moves` | Labels keyed by `brace`, `interrupt`, `repair`, `amplify`, `burst`, `evade`. Keys, descriptions of mechanics, and input mapping stay constant. |
| `tactics` | Optional labels keyed by `rally` and `focus`. Defaults are **Rally Check** and **Focused Strike**. Role names, input keys, and the **Taunt** action stay constant. |
| `rig` | Optional `fantasy` or `scifi`: which host-drawn fighter set (sword knight, orb mender, archer — or blade trooper, nano-medic, pulse-bow) animates the windups. Poses and timings are identical; only the art differs. |
| `motion` | `ring` or `spark`, a host-defined cosmetic effect. The host owns the duration and removes decorative motion when reduced motion is enabled. Text, meters, and static state indicators carry the same information with motion disabled. |
| `sound` | Optional `sine` or `triangle` waveform per `cast`, `interrupt`, `amplify`, `burst`, or `impact`. The host owns frequencies, note times, gain, envelopes, pulse grid, and mute. An omitted patch keeps the host sound. Muting suppresses all audio regardless of pack; no information depends on hearing a cue. |

Use self-contained SVG in plain local files, not remote art, script, HTML, CSS, or external fonts. Portraits are decorative (`alt=""`) and never replace the named health/timing display. Labels are plain text. No callbacks, selectors, executable templates, combat constants, or clock fields belong in a pack. At build time, local art becomes image data URLs, not DOM markup. The standalone file never fetches a pack.

## What the presenter gets

- A read-only snapshot containing simulation time `t` in seconds, encounter phase, encounter and lane health, absolute cast and relay deadlines, readiness, and outcome. IDs are shared with the core; pack labels are never written back.
- Ordered one-shot events with `{ seq, type, t, source, targets, ...payload }`. `seq` is a run-local, increasing integer assigned by the core; it defines delivery order, including when events share the same nondecreasing simulation time `t` in seconds. Entity IDs are `tank`, `support`, `striker`, `scout`, and `boss`. `source` may be `null`; `targets` are destination IDs in deterministic order. A state transition may target no entity. Numeric payloads (e.g. `damage`, `until`) retain their core meaning. Windows are derived from snapshots, not reconstructed from animations. The presenter's delivery cursor advances for every event, even while muted; a skin change reprojects the current snapshot and clears old cosmetics without resetting the cursor.

Example: `[{"seq":1,"type":"cast","t":6,"source":"boss","targets":["tank","support","striker"],"until":9},{"seq":2,"type":"interrupt","t":6.4,"source":"tank","targets":["boss"]}]`. Fantasy labels the cast **Grave Toll** and the interrupt **Rimstrike**; their IDs, deadlines, and destinations are the same in every pack.

**Watch preview** plays a recorded solo clear through the same presenter. `../fixtures/preview.json` contains the exact input frames at 60 Hz, `[frame, lane, move]` (zero-based lane; move `0` is main, `1` is utility). The core records snapshots and semantic events from these inputs once on entry; while playing, combat inputs are disabled and the appearance picker is live. Retry replays the same recording. Leaving starts a fresh live fight with the prior roster.

`node encounter/build.mjs --check` checks the checked-in artifact. `node --test encounter/parity.test.mjs` checks health, timers, windows, scoring, and outcomes every frame against the verified pre-skin revision (requires Git history for `013220f`). The browser test runs the actual offline artifact under both packs and with mid-fight switches; run `node --test encounter/browser.test.mjs` with Chromium installed (`CHROMIUM_BIN` overrides `chromium`).
