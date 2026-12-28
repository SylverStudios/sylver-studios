# Playtest telemetry

Local playtesting only. The game posts small batches of gameplay aggregates to a
tiny Node server, which serves the built game and keeps everything in one SQLite
file. Nothing goes to a third party, and the whole thing comes out cleanly when
playtesting is over (see [Tearing it out](#tearing-it-out)).

| Piece                                                  | Where                                                      |
| ------------------------------------------------------ | ---------------------------------------------------------- |
| Client: tracker, batching, the `telemetry` facade      | `src/game/telemetry/`                                      |
| Event schema, shared with the server                   | `src/game/telemetry/schema.ts`                             |
| Server: static `dist/` + `POST /api/playtest` + SQLite | `tools/playtest-server.mjs`                                |
| Markdown report                                        | `tools/playtest-report.mjs`                                |
| Tests                                                  | `src/game/telemetry/telemetry.test.ts`, `tools/*.test.mjs` |

## Running it

The default build (`vp build`, `pnpm --filter gigavirus build`) is the public one.
It has no playtest client and ignores every address parameter on this page, and
`tools/public-build.test.mjs` fails if any of that comes back. Only
`--mode playtest` (or `pnpm --filter gigavirus build:playtest`) makes the build
this page describes; `src/game/playtest.ts` holds the switch. `vp dev` and the
tests run with it on.

Build with that mode, then serve `dist/` with the playtest server instead of `vp preview`:

```sh
cd games/gigavirus
npx vp build --mode playtest
PLAYTEST_HOST=0.0.0.0 PLAYTEST_PORT=4193 node tools/playtest-server.mjs
```

After pulling, rebuild and restart the server. The build id that events carry is
the git sha baked in at build time, with `-dirty` when `games/gigavirus` had
uncommitted changes. The server reads the event schema when it starts.

| Variable              | Default                                   | Meaning                                                      |
| --------------------- | ----------------------------------------- | ------------------------------------------------------------ |
| `PLAYTEST_PORT`       | `4193`                                    | Port to listen on                                            |
| `PLAYTEST_HOST`       | `0.0.0.0`                                 | Address to bind (IPv4)                                       |
| `PLAYTEST_DIST`       | `games/gigavirus/dist`                    | Built game to serve                                          |
| `PLAYTEST_DB`         | `~/.capy/work/playtests/playtests.sqlite` | Live database (must be outside `PLAYTEST_DIST`)              |
| `PLAYTEST_EXPORT_DIR` | `~/.capy/work/playtests/export`           | Snapshot, `runs.jsonl`, `runs.csv` (outside `PLAYTEST_DIST`) |
| `PLAYTEST_ORIGINS`    | (none)                                    | Extra page origins allowed to post, comma-separated          |
| `PLAYTEST_IP_HEADER`  | `x-real-ip`                               | Client-address header a local or private proxy sets          |

Keep the live database on local disk, and point `PLAYTEST_EXPORT_DIR` at the
synced folder. The server writes a consistent copy of the database there
(`VACUUM INTO`, then a rename), plus `runs.jsonl` and `runs.csv` with one line
per run. It does this 15 s after a run ends, and never more than 10 minutes after
the first write that is not in a snapshot yet. If the live database is missing
when the server starts (a fresh machine), it restores it from that snapshot.

### How the game finds the server

On boot, a playtest build probes `api/playtest` on its own origin, with a 4 s timeout
and no redirects. It turns on only if the answer is exactly
`{"service":"gigavirus-playtest","v":1}`, meaning this server at this schema
version. Anything else means no telemetry for that page load. That includes
`vp dev`, `vp preview`, static hosting, tests, another server, and a generic
`{"ok":true}`. In that case every telemetry call is a no-op, nothing is posted,
and nothing is written to the device.

### Testers

Tell testers that the playtest link records how they play: deaths, hits, time
per stage, choices, input mode and device type. Ask them to pick an alias rather
than their real name.

- `?who=Alias` sets an alias. The device remembers it once the playtest server
  has answered.
- `?who=-` forgets it on that device. Forgetting does not erase rows already
  stored; delete them from the database if asked.
- `?unlock=all` (playtest only, alongside `?who=`) lets that session draft and read in
  the Codex every card a feat still locks, without writing any feat, seen unlock or NEW
  mark to the save; the Title shows PLAYTEST: ALL CARDS. Its `session` and `runStart`
  events carry `unlock: "all"` (read it from `events.data`); without the parameter
  the field is absent.
- Without an alias, runs are grouped by a random install id. It is also kept in
  `localStorage`, and only after the server has answered.

A device or alias is not a person: one tester may use two devices, and two
testers may share one.

### Saves follow the alias

A playtest address can change (a preview link expires, a new one is minted), and
the browser keeps the game's save per address. So for a tester with an alias,
the game also keeps their save on the playtest server:

- Every save the server accepts for an alias bumps the alias's revision, and
  that save becomes the alias's current save, whichever install sent it. Each
  page holds the revision it confirmed itself and its save as confirmed, so it
  knows whether it is out of date and whether it changed its save since; the
  device also keeps them (under `gigavirus.save.sync`) for its next page load.
- It posts the save to `api/playtest/save` when the page loads, at each run's
  start and end, and when the tab hides, but only when it changed since it was
  last confirmed and has at least one run. Each post names the revision this
  page confirmed; the server stores it only if that is still the alias's
  revision. Otherwise it refuses it (keeping it in the history) and answers with
  the alias's current save, which the page loads (at once outside a run,
  reloading the page; at the end of a run otherwise, after posting the run's
  final save to the history). A page never posts while another tab has changed
  the save on disk; it keeps its copy and reloads instead. Checks and posts from
  one page go one at a time, and a save the server holds because this page
  posted it counts as this page's own. Each post also carries a sequence number
  that only grows, so a delayed older post from an install never replaces a
  newer one.
- On every page load (and when the page comes back into view outside a run), the
  device checks the alias's revision before the start gate opens:
  - no save on disk (such as the first visit to a new address): it takes the
    alias's current save;
  - confirmed and up to date: it keeps its save, and posts it if it changed
    (for example after playing offline);
  - out of date and unchanged since confirmed: it takes the alias's current
    save;
  - out of date and changed since confirmed (it played while another install
    saved): **the server's save wins**. The device's copy is posted, refused,
    and kept in `save_history`, so it can be put back by hand (below).
    A save taken this way before the gate is applied in place, with no reload.
- A save that was never confirmed is provisional and is never posted until it
  is settled: a just-imported save (below), or one made while the server could
  not be checked (such as a new address that played offline). If the alias
  already has a version-3 save on the server, that save replaces it, and the
  device's copy goes to `save_history`. Otherwise the device posts the better
  of its save and the alias's best old-format save (more runs) as the alias's
  first migrated save. The server stores that only while the alias has no
  version-3 save and only if no old-format save has more runs; otherwise it
  answers with the winner, which the device takes instead. The gate waits at
  most 4 s for this, then opens on the save it has; a late answer is ignored
  and the save stays provisional until a later load settles it.
- Saves from version 3 on live under the browser key `gigavirus.save.v3`. The
  first load on a version-3 build imports the old `gigavirus.save` once; that
  key is never read again or written, so an old cached build that still writes
  it cannot erase the migrated save. Reset writes a fresh save rather than
  deleting it, so the old one is not imported again.
- An old cached build (version-2 saves) may still post. Once the alias has a
  version-3 save, those posts are refused (and kept in the history); the old
  build gets an ordinary answer and plays on.
- A second tab never writes a stale copy: before every write the game re-reads
  the save, and if another tab changed it, it reloads instead.
- Nothing a player earned is lost. Every path that replaces a page's save with
  the server's (a refusal, a settled import, a recheck, a page load) goes
  through one step that first keeps the page's save as it is at that instant, in
  memory and on disk, and any post queued before that is only archived, never
  sent as a current save. Any copy a page gives up for the server's save (or
  cannot write because another tab moved on) is posted as an archive,
  which the server only appends to the history; until the server has it, it
  waits in the browser under `gigavirus.save.unsent` and is sent on the next
  contact. Every post, stored, refused or archived, is appended to
  the `save_history` table (alias, install, sequence, save version, runs,
  received time, whether it was stored, and the save itself), which is never
  updated or deleted. The first start of this server copies the existing
  `saves` rows into it. (`saves` keeps one current row per alias and install,
  and `save_heads` the alias's revision and current install.)

To move a tester to a new address: have them open the old address once on the
build with this feature (with their alias remembered or in `?who=`). Then give
them the new address with the same `?who=Alias`.

Anyone who knows an alias can fetch its save. It holds only game progress and
settings.

#### Restore a save by hand

Run these on the playtest host against the live database (`PLAYTEST_DB`,
default `~/.capy/work/playtests/playtests.sqlite`). The server can keep running.

1. List the alias's saves, newest last:

   ```sh
   WHO=RJ node --input-type=module <<'EOF'
   import { DatabaseSync } from "node:sqlite";
   const db = new DatabaseSync(process.env.PLAYTEST_DB);
   console.table(db.prepare(`SELECT id, install, version, runs, received_at, stored,
     json_extract(save, '$.meta.dna') AS dna, json_extract(save, '$.meta.genes') AS genes
     FROM save_history WHERE who = ? ORDER BY id`).all(process.env.WHO));
   EOF
   ```

2. Pick the `id` to restore and make it the alias's current save. It goes in
   as a new install row and becomes the alias's head with a new revision, so
   every device takes it on its next load (a device that changed its save since
   has that copy kept in the history). Nothing existing is changed:

   ```sh
   ID=42 node --input-type=module <<'EOF'
   import { DatabaseSync } from "node:sqlite";
   const db = new DatabaseSync(process.env.PLAYTEST_DB);
   const r = db.prepare("SELECT who, save FROM save_history WHERE id = ?").get(Number(process.env.ID));
   const install = `restored${process.env.ID}`;
   const now = new Date().toISOString();
   db.exec("BEGIN IMMEDIATE");
   db.prepare("INSERT INTO saves (who, install, seq, updated_at, save) VALUES (?, ?, ?, ?, ?)")
     .run(r.who, install, Date.now(), now, r.save);
   db.prepare(`INSERT INTO save_heads (who, rev, install, updated_at) VALUES (?, 1, ?, ?)
     ON CONFLICT (who) DO UPDATE SET rev = save_heads.rev + 1,
       install = excluded.install, updated_at = excluded.updated_at`).run(r.who, install, now);
   db.exec("COMMIT");
   console.log("restored", r.who, "from history id", process.env.ID);
   EOF
   ```

   Restoring the same id twice fails on the install name: set `install` to a
   new name such as `restored42b`.

3. Have the tester reload the game with `?who=Alias` (any address). An open page
   picks it up when it comes back into view outside a run.

## Report

```sh
node tools/playtest-report.mjs                       # everything, per build, per tester
node tools/playtest-report.mjs --build 7544892 --only builds
node tools/playtest-report.mjs --who Mo --since 2026-12-01
node tools/playtest-report.mjs --db <export dir>/playtests.sqlite --bots
```

`--db` defaults to `$PLAYTEST_DB`, then the default live path; a snapshot reads
the same way. Bot (`?bot=`) and `?debug=1` runs are left out unless `--bots`.

Each section covers:

- runs and outcomes, and stage reached
- deaths by cause, proven attack and band
- band split times
- hits per minute by source
- gate credit on body hits: short on-screen reads among measured gated hits,
  and what else sat in their credit
- DASH use
- wall versus interior time
- boss fights
- attack outcomes and readable tell time

Split times count only bands the player grew out of. Bands cut short by a death,
quit or closed tab are counted separately and never treated as splits. Text from
the database is escaped before it goes into the Markdown.

For anything else, query SQLite directly. The `event_rows` view puts the session
and run context on every event row: tester, build, tuning, seed, attempt, tier,
input, viewport and device.

```sql
SELECT build, stage, json_extract(data, '$.src') AS src, count(*)
FROM event_rows WHERE type = 'hit' AND bot = 0 GROUP BY 1, 2, 3 ORDER BY 4 DESC;
```

Join attack records to hits by run, stage and attack id: `hit.atkId` matches
`attack.id`. The id is local to the stage, and it is not the batch `seq` column.

## What is stored

| Table      | One row per       | Holds                                                                                                                                              |
| ---------- | ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| `sessions` | page load         | install id, alias, build, tuning hash, device (`ios-safari` and the like), viewport, DPR, touch, input mode, debug/bot flags                       |
| `runs`     | run               | seed, strain, resistance, attempt, tier, input and viewport at run start, result, stage reached, score, cause, sim and wall seconds, raw start/end |
| `events`   | event             | `type`, `run`, `stage`, sim time `t`, client clock `at`, and the full event as JSON in `data`                                                      |
| `saves`    | alias and install | the newest save that install posted under that alias, its sequence number, and when                                                                |
| `meta`     | key               | schema version                                                                                                                                     |

Shared context:

- **On every event:** `run`, `stage` and `t` (sim seconds). The rest of the
  shared context lives once on the session and run rows, and `event_rows` joins
  it back.
- **Mutation stacks** (`mut`): carried on `stageStart`, `bandEnd`, `hit`,
  `bossEnd`, `stageEnd` and `runEnd`. Between those, `pick` events give
  every change.
- **Attempt:** the save's run count, including this run.
- **Tier:** total gene ranks bought. It is a coarse investment bucket, not a
  skill rating.

Units and conventions:

- Masses are in the sim's units, radius squared.
- A `null` means "not measured". It never means zero.

Event types and their fields live in `src/game/telemetry/schema.ts`, which is
the contract:

- `session`, `runStart`, `runEnd`, `page` (hidden/visible).
- `stageStart`, `stageEnd`, and `stagePart`. `stagePart` is the open stage's
  summary so far, sent when the tab hides; it stands in when no `stageEnd`
  follows.
- `bandEnd`: one per feed band, the player's size band between ladder edges.
  - Fields: time in band, first meal, meals, mass gained, time with no useful
    food in view, time at the rim, lunges, hits, pips in and out, input mix.
  - The meal that crosses an edge counts toward the band it closes.
  - Hits, dashes and deaths name the furthest band reached, so a spill never
    moves them back a band.
- `exposure`: per band and species, for bodies on screen and clear of the thumb
  zones.
  - `visMs`: time the species is visible.
  - `redMs`: time a dangerous one is visible.
  - `redBodyMs`: dangerous bodies × time.
  - `first`: first sighting.
  - `held`: times the threat gate held one back.
- `attack`: one per enemy attack, from tell to resolution.
  - Fields: actor, kind, tell and first release times, outcome, readable tell ms
    (on screen and clear of the thumb zones, between tell and release), time
    under a thumb zone, and the closest gap to the player.
  - Outcomes: `hit` (the attacker's own body touched the player within 2 s of
    release), `nohit`, `cancel`, `gone`, `restart` or `end`.
- `hit` and `death`:
  - Source and the proven attack: its kind, id, tell length and readable tell
    ms. `atk` is `contact` for a body touch outside a released attack, and
    `null` for projectiles and creature-less sources until the sim names the
    attack behind them.
  - Radius after the hit, spill, pips, distance to the wall, speed entering the
    frame (before knockback), steering, time since the last DASH, charges left,
    input scheme.
  - On a hit the Vein or Cortex gate let through, the gate's credit: `cue`
    (`visible`, or `edge` for a body only ever on the edge rail), `creditMs`
    credited, `need` (ms required, max(floor, 0.55 + R)), `reversal` (R),
    `visibleMs` (the body's last unbroken on-screen stretch), `railMs`
    (edge-rail time inside the credited stretch) and `inheritMs` (credit a
    shot took from its shooter's tell before the shot existed). The parts are
    not additive: an earlier on-screen stretch can sit in the same credit.
- `dash`, `critical`, `sample`. `sample` comes every 3 sim s: radius,
  distance from center as a fraction of the arena radius, larger creatures in
  view, fps. `fps` comes from Phaser's smoothed delta; `rawFps` from the
  browser's frame timestamps, and `unfocused` is the share of frames drawn
  while the window lacked focus.
- `display`: after the first 60 visible frames counted from the first focused
  frame on the Title or in a run (loading and a phone's untouched first
  seconds are not timed), outside any run, and again
  after each `runStart` and each context restore (then with the run): the renderer Phaser runs (`renderer`: `webgl`, or `canvas` for its
  fallback), the GPU name and vendor (`gl`, `vendor`, unmasked where the
  browser allows), whether it is a software renderer (`sw`), WebGL's
  `maxTex`, the canvas backing size (`cw`, `ch`) and the median frame rate
  over those frames (`hz`, the refresh rate unless drawing is slower).
- `glContext`: each WebGL context loss or restore, with the session's counts
  so far.
- `slowDevice`: once per session, counted from the same first focused frame on
  the Title or in a run, the first visible 5 s whose raw frame rate
  stayed under 30, with the game's mean frame work and unfocused share over
  it, and its longest raw frame (`hitch`, ms), so one stall shows apart from a
  slow stretch. It carries the run and stage when one was open.
- `hitch`: from the same first focused frame on, each visible frame longer than
  250 ms, at most 6 a session (`n` counts them; the first visible frame after a
  hidden one is not counted): its raw interval (`ms`), the game's own work in
  it, `focused`, the active scenes bottom to top (`scenes`) and, when the draft
  screen is up, the tier of each card on it (`row`).
- `bloomStep`: once per page, when five focused, visible gameplay seconds stayed
  under 30 raw fps on a canvas still on the full-size bloom blur: the stretch's
  raw frame rate and length and the canvas backing size. Every Play scene after
  it uses the quarter-size blur for the rest of the page.
- `draft`, `reroll`, `banish`, `pick`.
- `bossStart`: player and boss mass, and the edible non-hazard food alive at
  the start.
- `bossPhase`.
- `bossMeal`: the meals in the fight, with prey id and mass gained: the
  player's, and the boss's own at the feast (`who: "boss"`).
- `bossSatellite`: the Colony's satellites: `what` is `plant` as a bud sets off
  (`x`, `y` is the spot it heads for) and `root` where it took hold at its spot.
  `stop` is where the player threatened a bud and it stopped to dig in; then comes
  `dug` as it takes hold there, or `bite` if the player ate it first. `eatBud` is a
  bud eaten while it crawled and `eat` a whole satellite eaten. Each has `dist` from
  the player's center, its radius `r` and the player's radius `pr`.
- `bossSet`: each seed or sac set, with caught, expired, left, and the mean gap
  from the boss's skin when each part settled.
- `bossEnd`.

A 175 s bot run comes to about 240 events and 45 KB.

Privacy:

- No raw touch or position streams; only per-band and per-attack aggregates.
- Personal data is limited to the optional alias, a coarse device class, and a
  random install id, plus the GPU name and vendor the browser reports to
  WebGL. There is
  no user agent and no URL query.
- The client address is used in memory for rate limits and never written.

### Limits and trust

Treat everything posted as unverified: anyone who can load the page can post.

- **Same origin:** the server takes browser writes only from its own pages. Fetch
  metadata (`Sec-Fetch-Site: same-origin`) decides when the browser sends it.
  Otherwise the `Origin` must name the host or an entry in `PLAYTEST_ORIGINS`.
- **Schema:** each event must match the shared schema exactly: a known type,
  known fields, typed values, and tokens with no markup.
- **Sizes:** sizes are counted in UTF-8 bytes. A batch holds at most 64 KiB and
  200 events. An event is at most 4 KiB, with at most 40 list items or keys.
- **Ownership:** a run stays with the session that opened it, and a session stays
  with its install.
- **Rate limits:**
  - Each client gets a burst of 30 requests, refilled at one per 2 s. A loopback
    or private proxy names the client through `PLAYTEST_IP_HEADER`, which the
    Capy preview proxy sets.
  - Everyone together gets a burst of 120, refilled at 4 per second.
  - Each session gets at most 50,000 events, and the database stops taking
    events at 1 GiB.
- **Retries:** batches carry a sequence number, so a retried batch that already
  landed is skipped.

### Caching

Only Vite's content-hashed bundles (`assets/<name>-<hash>.js`) are cached as
immutable. `index.html`, the art and audio manifests, and every art and audio
file keep their names across builds. They revalidate on each load (`no-cache`
plus an ETag), so testers get new art and sound right after a merge.

### Fields waiting on the sim

These are declared optional in `schema.ts`. They stay absent until the sim emits
what they need. The spec handed to the builders lists the event names and
payloads.

| Field                                                         | Needs                                                                   |
| ------------------------------------------------------------- | ----------------------------------------------------------------------- |
| `hit.creditMs` and the rest outside the Vein and Cortex gates | the warning those stages credit to the hit                              |
| `hit.atkId` for projectiles                                   | the attack id carried by each projectile and its hit                    |
| `exposure.declined`                                           | attack-declined counts by first blocker, per eligible opportunity       |
| `attack.target`, `attack.lock`                                | the meal or lane an attack aims at, and when its aim locks              |
| `attack.reason`                                               | why a tell was canceled                                                 |
| `attack.routes`                                               | escape routes, only where a solver counts them                          |
| `bossSet.planned`, `bossSet.crossed`                          | each part's planned and actual crossing times, and its landing skin gap |

When the sim gains one, read it in `tracker.ts`, `attacks.ts` or `boss.ts`
and fill the field. The server and report need no change.

## Changing the schema

To add an event or a field, add it to `EventFields` and to `EVENT_SPECS` in
`schema.ts`. The compiler fails when the two disagree. The server rejects event
types and values the specs do not allow, but strips a field it does not know and
keeps the rest of the event, counting what it stripped under `dropped` in its
reply. A client one field ahead of the server (a page loaded from a new build
before the server restarts) keeps its events and loses only the new field. Client
and server ship from the same build, so rebuild and restart both. Bump `SCHEMA_VERSION` only for a change that alters
the meaning of an existing field, and make the report read both versions.

## Tearing it out

1. Delete `src/game/telemetry/`, `tools/public-build.test.mjs`, `tools/playtest-server.mjs`,
   `tools/playtest-report.mjs`, their tests, and this file.
2. Remove the `telemetry` import and calls in these files:
   - `src/game/boot.ts` (`startSession`)
   - `src/game/meta.ts` (`endRun`)
   - `src/game/scenes/PlayScene.ts` (`startRun`, `startStage`, `frame`, `pick`)
   - `src/game/scenes/DraftScene.ts` (`draft`, `reroll`, `banish`)
3. In `vite.config.ts`, drop `gitBuild`, the `__GV_BUILD__` define, and the
   `tools/**/*.test.mjs` test include.
4. Serve the preview with `vp preview` again.

The one sim change made for telemetry is harmless to keep: `hit.bySpecies` now
names the source for hits with no creature behind them (Colony `lash`, Cortex
`arc`).
