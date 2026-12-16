# Playtest telemetry

Local playtesting only. The game posts small batches of gameplay aggregates to a
tiny Node server, which serves the built game and keeps everything in one SQLite
file. Nothing goes to a third party, and the whole thing comes out cleanly when
playtesting is over (see [Tearing it out](#tearing-it-out)).

| Piece                                                  | Where                                                      |
| ------------------------------------------------------ | ---------------------------------------------------------- |
| Client: tracker, batching, the `telemetry` facade      | `src/game/telemetry/`                                      |
| Server: static `dist/` + `POST /api/playtest` + SQLite | `tools/playtest-server.mjs`                                |
| Markdown report                                        | `tools/playtest-report.mjs`                                |
| Tests                                                  | `src/game/telemetry/telemetry.test.ts`, `tools/*.test.mjs` |

## Running it

Build, then serve `dist/` with the playtest server instead of `vp preview`:

```sh
cd packages/gigavirus
npx vp build
PLAYTEST_HOST=0.0.0.0 PLAYTEST_PORT=4193 node tools/playtest-server.mjs
```

Rebuild after pulling: the build id the events carry is the git sha baked in at
build time (`-dirty` when `packages/gigavirus` had uncommitted changes).

| Variable              | Default                                   | Meaning                            |
| --------------------- | ----------------------------------------- | ---------------------------------- |
| `PLAYTEST_PORT`       | `4193`                                    | Port to listen on                  |
| `PLAYTEST_HOST`       | `0.0.0.0`                                 | Address to bind (IPv4)             |
| `PLAYTEST_DIST`       | `packages/gigavirus/dist`                 | Built game to serve                |
| `PLAYTEST_DB`         | `~/.capy/work/playtests/playtests.sqlite` | Live database                      |
| `PLAYTEST_EXPORT_DIR` | `~/.capy/work/playtests/export`           | Snapshot, `runs.jsonl`, `runs.csv` |

Keep the live database on local disk. Point `PLAYTEST_EXPORT_DIR` at the synced
folder instead: the server writes a consistent copy there (`VACUUM INTO`, then
rename) 15 s after a run ends and every 10 minutes, plus `runs.jsonl` and
`runs.csv` with one line per run. When the live database is missing on start
(a fresh machine), the server restores it from that snapshot.

The game finds the server on its own: on boot it probes `api/playtest` next to
`index.html`. With no server there (`vp dev`, `vp preview`, static hosting,
tests) the probe fails once and every telemetry call stays a no-op.

### Naming testers

Open the game with `?who=Name` once; the name is remembered on that device and
stripped from the recorded URL. `?who=-` forgets it. Without a name, runs are
still grouped by a random install id kept in `localStorage`.

## Report

```sh
node tools/playtest-report.mjs                       # everything, per build, per tester
node tools/playtest-report.mjs --build 7544892 --only builds
node tools/playtest-report.mjs --who Mo --since 2026-12-01
node tools/playtest-report.mjs --db <export dir>/playtests.sqlite --bots
```

`--db` defaults to `$PLAYTEST_DB`, then the default live path; a snapshot reads
the same way. Bot (`?bot=`) and `?debug=1` runs are left out unless `--bots`.
Each section covers runs and outcomes, stage reached, deaths by cause, attack and
band, band split times, hits per minute by source, DASH use, wall versus
interior time, boss fights, and attacks (read time, outcomes).

For anything else, query SQLite directly. The `event_rows` view puts the
session and run context (tester, build, tuning, seed, attempt, tier, input,
viewport) on every event row:

```sql
SELECT build, stage, json_extract(data, '$.src') AS src, count(*)
FROM event_rows WHERE type = 'hit' AND bot = 0 GROUP BY 1, 2, 3 ORDER BY 4 DESC;
```

## What is stored

| Table      | One row per | Holds                                                                                                                                     |
| ---------- | ----------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `sessions` | page load   | build, tuning hash, tester, user agent, viewport, DPR, touch, input mode, debug/bot flags                                                 |
| `runs`     | run         | seed, strain, resistance, attempt, tier, input, viewport, result, stage reached, score, cause, sim and wall seconds, raw start/end events |
| `events`   | event       | `type`, `run`, `stage`, sim time `t`, client clock `at`, and the full event as JSON in `data`                                             |
| `meta`     | key         | schema version                                                                                                                            |

Every event carries `run`, `stage` and `t` (sim seconds); the rest of the
shared context lives once on the session and run rows and is joined back by
`event_rows`. Mutation stacks (`mut`) ride on `stageStart`, `bandEnd`, `hit`,
`bossEnd`, `stageEnd` and `runEnd`; between those, `pick` events give every
change.

Event types (fields in `src/game/telemetry/schema.ts`, which is the contract):

- `session`, `runStart`, `runEnd`, `page` (hidden/visible).
- `stageStart`, `stageEnd`, and `stagePart` (the open stage's summary so far,
  sent when the tab hides; it stands in when no `stageEnd` follows).
- `bandEnd`: one per feed band (the player's size band between ladder edges):
  time in band, first meal, meals, area eaten, time with no useful food in
  view, time at the rim, lunges, hits, pips in and out, input mix.
- `exposure`: per band and species, time on screen, time a threat was on
  screen, threat-body time, time it was telegraphing, first sighting, and times
  the threat gate held it back.
- `attack`: one per enemy attack from tell to resolution: actor, kind, tell
  and release times, outcome (`hit`, `dodged`, `cancel`, `gone`, `end`), how
  long it was readable on screen versus under a thumb zone, and the closest gap
  to the player.
- `hit` and `death`: source, linked attack and its warning time, whether the
  source was on screen, size, pips, distance to the wall, speed, steering, time
  since the last DASH, charges left, input scheme.
- `dash`, `critical`, `sample` (every 3 sim s: size, distance from center
  as a fraction of the arena radius, larger creatures in view, fps).
- `draft`, `reroll`, `banish`, `pick`.
- `bossStart`, `bossPhase`, `bossMeal`, `bossSet` (each seed or sac set:
  caught, expired, left), `bossEnd`.

A run of about 95 s comes to roughly 110 events and 18 KB, sent as a few
batches.

Privacy: no raw touch or position streams, only per-band and per-attack
aggregates. Personal data is limited to the optional tester name, the user
agent, and a random install id. The client IP is used in memory for rate limits
and never written.

### Limits

The server validates every batch (schema version, ids, sizes) and drops what
does not fit: 64 KB and 200 events per batch, 4 KB per event, strings of 160
characters, 40 array items or object keys, nesting depth 3. Each client gets a
burst of 30 requests refilled at one per 2 s, each session at most 50,000
events, and the database stops taking events at 1 GB. Batches carry a sequence
number, so a retried batch that already landed is skipped.

### Fields waiting on the sim

These are declared optional in `schema.ts` and stay absent until the sim emits
what they need:

| Field                                | Needs                                                                                  |
| ------------------------------------ | -------------------------------------------------------------------------------------- |
| `exposure.declined`                  | an attack-declined event with a reason                                                 |
| `attack.target`                      | the meal or lane an attack aims at                                                     |
| `attack.lock`                        | the moment an attack's aim locks                                                       |
| `attack.reason`                      | why a tell was cancelled                                                               |
| `attack.routes`                      | escape routes left open at release                                                     |
| `attack.abandoned`                   | the player giving up the meal under threat                                             |
| `hit.need`, `hit.reversal`           | the gate's required warning (budget times measured reversal) and the measured reversal |
| `bossMeal` with `who: "boss"`        | an event when the boss eats a part or leftover                                         |
| `bossSet.planned`, `bossSet.crossed` | planned and actual crossing times for a set                                            |

When the sim gains one, read it in `tracker.ts`, `attacks.ts` or `boss.ts` and
fill the field; the server and report need no change.

## Changing the schema

Add fields freely: the server stores whatever validates, and old rows keep
their JSON. Bump `SCHEMA_VERSION` in `schema.ts` only for a change that alters
the meaning of an existing field, and make the report read both versions.

## Tearing it out

1. Delete `src/game/telemetry/`, `tools/playtest-server.mjs`,
   `tools/playtest-report.mjs`, their tests, and this file.
2. Remove the `telemetry` import and calls in `src/game/boot.ts`
   (`startSession`), `src/game/meta.ts` (`endRun`),
   `src/game/scenes/PlayScene.ts` (`startRun`, `startStage`, `frame`, `pick`)
   and `src/game/scenes/DraftScene.ts` (`draft`, `reroll`, `banish`).
3. In `vite.config.ts`, drop `gitBuild` and the `__GV_BUILD__` define, and the
   `tools/**/*.test.mjs` test include.
4. Serve the preview with `vp preview` again.

The one sim change made for telemetry, `hit.bySpecies` naming the source for
hits with no creature behind them (Colony `scar`, Cortex `arc`), is harmless to
keep.
