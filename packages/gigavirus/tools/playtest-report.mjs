#!/usr/bin/env node
// GIGAVIRUS playtest report: a markdown summary of the playtest database, for
// everything together, per build and per tester. See tools/PLAYTEST.md.
//
//   node tools/playtest-report.mjs [--db FILE] [--build SHA] [--who NAME] [--since ISO]
//                                  [--bots] [--only all|builds|testers]
//
// --db defaults to $PLAYTEST_DB, then ~/.capy/work/playtests/playtests.sqlite; the
// snapshot in the export directory (playtests.sqlite) reads the same way.
// Bot-piloted and ?debug=1 runs are left out unless --bots is given.

import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

const STAGES = ["dish", "vein", "cortex"];

export function parseArgs(argv) {
  const opts = { db: "", build: "", who: "", since: "", bots: false, only: "" };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--bots") {
      opts.bots = true;
    } else if (a.startsWith("--") && a.slice(2) in opts) {
      opts[a.slice(2)] = argv[++i] ?? "";
    } else {
      throw new Error(`unknown argument ${a}`);
    }
  }
  opts.db ||=
    process.env.PLAYTEST_DB ||
    path.join(os.homedir(), ".capy", "work", "playtests", "playtests.sqlite");
  return opts;
}

function median(xs) {
  const v = xs.filter((x) => Number.isFinite(x)).toSorted((a, b) => a - b);
  if (v.length === 0) {
    return Number.NaN;
  }
  const m = Math.floor(v.length / 2);
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
}

function sum(xs) {
  return xs.reduce((a, b) => a + (Number.isFinite(b) ? b : 0), 0);
}

function fmt(n, digits = 1) {
  return Number.isFinite(n) ? n.toFixed(digits) : "–";
}

function pct(a, b) {
  return b > 0 ? `${Math.round((100 * a) / b)}%` : "–";
}

/** Text from the database is untrusted: escape anything that could change the Markdown around it. */
export function md(text) {
  return String(text)
    .replaceAll(/[\\`*_[\]<>|#~]/g, String.raw`\$&`)
    .replaceAll(/[\r\n]+/g, " ");
}

function line(cells) {
  return `| ${cells.map(md).join(" | ")} |`;
}

function table(head, rows) {
  if (rows.length === 0) {
    return "_none_\n";
  }
  return [line(head), line(head.map(() => "---")), ...rows.map(line)].join("\n") + "\n";
}

function stageOrder(a, b) {
  const ia = STAGES.indexOf(a);
  const ib = STAGES.indexOf(b);
  return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || String(a).localeCompare(String(b));
}

function inc(map, key, n = 1) {
  map.set(key, (map.get(key) ?? 0) + n);
}

function dominant(input) {
  let best = "";
  let most = -1;
  for (const [k, v] of Object.entries(input ?? {})) {
    if (v > most) {
      best = k;
      most = v;
    }
  }
  return best === "touch" ? "touch" : best ? "mouse/keys" : "unknown";
}

export function tester(run) {
  return run.who || `anon-${String(run.install).slice(0, 6)}`;
}

/** Loads the runs that pass the filters, each with its events grouped by type. */
export function load(db, opts) {
  const runs = db
    .prepare(
      `SELECT r.*, s.device, s.vw AS svw, s.vh AS svh, s.touch FROM runs r
       LEFT JOIN sessions s ON s.id = r.session ORDER BY r.started_at`,
    )
    .all()
    .filter(
      (r) =>
        (opts.bots || (!r.bot && !r.debug)) &&
        (!opts.build || r.build.startsWith(opts.build)) &&
        (!opts.who || tester(r).toLowerCase() === opts.who.toLowerCase()) &&
        (!opts.since || r.started_at >= opts.since),
    );
  const q = db.prepare("SELECT type, stage, t, data FROM events WHERE run = ? ORDER BY id");
  for (const r of runs) {
    r.ev = {};
    for (const row of q.all(r.id)) {
      const d = JSON.parse(row.data);
      (r.ev[row.type] ??= []).push(d);
    }
    r.stages = stageSummaries(r);
  }
  return runs;
}

/** One summary per stage played: its stageEnd, else the last stagePart, else what the events show. */
function stageSummaries(r) {
  const out = new Map();
  for (const s of r.ev.stageStart ?? []) {
    out.set(s.stage, {
      stage: s.stage,
      result: "abandoned",
      partial: true,
      feedS: 0,
      bossS: 0,
      dashes: 0,
      hits: 0,
    });
  }
  for (const s of r.ev.stagePart ?? []) {
    out.set(s.stage, { ...s, result: "abandoned", partial: true });
  }
  for (const s of r.ev.stageEnd ?? []) {
    out.set(s.stage, { ...s, partial: false });
  }
  return [...out.values()];
}

function activeMin(s) {
  return ((s.feedS ?? 0) + (s.bossS ?? 0)) / 60;
}

function runsSection(runs) {
  const results = new Map();
  for (const r of runs) {
    inc(results, r.result ?? "abandoned");
  }
  const rows = [...results].map(([k, n]) => [k, n, pct(n, runs.length)]);
  const simS = runs.map((r) => r.sim_s);
  const score = runs.map((r) => r.score);
  return (
    table(["Result", "Runs", "Share"], rows) +
    `\nMedian run: ${fmt(median(simS))} s of play, score ${fmt(median(score), 0)}. Attempts covered: ${fmt(Math.min(...runs.map((r) => r.attempt ?? Infinity)), 0)}–${fmt(Math.max(...runs.map((r) => r.attempt ?? -Infinity)), 0)}.\n`
  );
}

function reachedSection(runs) {
  const by = new Map();
  for (const r of runs) {
    for (const s of r.stages) {
      const e = by.get(s.stage) ?? { reached: 0, clear: 0, death: 0, quit: 0, abandoned: 0 };
      e.reached++;
      e[
        s.result === "clear"
          ? "clear"
          : s.result === "death"
            ? "death"
            : s.partial
              ? "abandoned"
              : "quit"
      ]++;
      by.set(s.stage, e);
    }
  }
  const rows = [...by]
    .toSorted(([a], [b]) => stageOrder(a, b))
    .map(([st, e]) => [st, e.reached, e.clear, e.death, e.quit, e.abandoned]);
  return table(["Stage", "Reached", "Cleared", "Died", "Quit", "Left open"], rows);
}

function bandLabel(stage, d) {
  return d.phase === "boss" ? `${stage} boss` : `${stage} b${d.band}`;
}

function deathsSection(runs) {
  const by = new Map();
  for (const r of runs) {
    for (const d of r.ev.death ?? []) {
      inc(by, [bandLabel(d.stage, d), d.cause, d.atk ?? "unproven"].join("\u0000"));
    }
  }
  const rows = [...by]
    .map(([k, n]) => [...k.split("\u0000"), n])
    .toSorted(
      (a, b) =>
        stageOrder(a[0].split(" ")[0], b[0].split(" ")[0]) ||
        a[0].localeCompare(b[0]) ||
        b[3] - a[3],
    );
  return (
    table(["Where", "Cause", "Attack", "Deaths"], rows) +
    "\nAttack: the released attack whose own body landed the blow, `contact` for a touch outside one, `unproven` for projectiles and sources the sim does not tie to an attack yet. Band: the furthest feed band reached.\n"
  );
}

/** A band is a completed split only when the player grew out of it (or reached critical mass). */
function completed(b) {
  return b.end === "grew" || b.end === "critical";
}

function splitsSection(runs) {
  const by = new Map();
  for (const r of runs) {
    for (const b of r.ev.bandEnd ?? []) {
      const e = by.get(b.stage) ?? new Map();
      const cell = e.get(b.band) ?? { done: [], cut: 0 };
      if (completed(b)) {
        cell.done.push(b.activeS);
      } else {
        cell.cut++;
      }
      e.set(b.band, cell);
      by.set(b.stage, e);
    }
  }
  const bands = [0, 1, 2, 3, 4];
  const rows = [...by]
    .toSorted(([a], [b]) => stageOrder(a, b))
    .map(([st, e]) => [
      st,
      ...bands.map((i) => {
        const c = e.get(i);
        if (!c) {
          return "–";
        }
        const done = c.done.length ? `${fmt(median(c.done))} (${c.done.length})` : "–";
        return c.cut ? `${done}, ${c.cut} cut short` : done;
      }),
    ]);
  return (
    table(["Stage", "b0 10→15", "b1 →22.5", "b2 →32.5", "b3 →47.5", "b4 →critical"], rows) +
    "\nMedian active seconds to grow out of each feed band, with the count. Bands that ended in a death, quit or closed tab are counted as cut short and left out of the times.\n"
  );
}

function hitsSection(runs) {
  const minutes = new Map();
  const hits = new Map();
  for (const r of runs) {
    for (const s of r.stages) {
      inc(minutes, s.stage, activeMin(s));
    }
    for (const h of r.ev.hit ?? []) {
      inc(hits, [h.stage, h.src].join("\u0000"));
    }
  }
  const rows = [...hits]
    .map(([k, n]) => {
      const [st, src] = k.split("\u0000");
      return [st, src, n, fmt(n / (minutes.get(st) || Number.NaN), 2)];
    })
    .toSorted((a, b) => stageOrder(a[0], b[0]) || b[2] - a[2]);
  const totals = [...minutes]
    .toSorted(([a], [b]) => stageOrder(a, b))
    .map(([st, m]) => `${st} ${fmt(m)} min`)
    .join(", ");
  return (
    table(["Stage", "Source", "Hits", "Per min"], rows) + `\nActive play: ${totals || "none"}.\n`
  );
}

const MEASURED = ["creditMs", "need", "visibleMs", "railMs", "inheritMs"];
/** Credit left beyond on-screen, rail and inherited time, up to one 60 Hz tick plus rounding, is not a source. */
const TICK_MS = 20;

/** What else sat in a short read's credited stretch; present, not proof it supplied the rest. */
function creditSources(h) {
  if (h.cue === "edge") {
    return "edge rail only";
  }
  const from = [];
  if (h.railMs > 0) {
    from.push("rail");
  }
  if (h.inheritMs > 0) {
    from.push("shooter's tell");
  }
  if (h.creditMs - h.visibleMs - h.railMs - h.inheritMs > TICK_MS) {
    from.push("earlier sight");
  }
  return from.length > 0 ? from.join(" + ") : "unexplained";
}

function creditSection(runs) {
  const by = new Map();
  const reads = new Map();
  for (const r of runs) {
    for (const h of r.ev.hit ?? []) {
      if (typeof h.cue !== "string" || !MEASURED.every((k) => Number.isFinite(h[k]))) {
        continue;
      }
      const e = by.get(h.stage) ?? { gated: 0, short: 0, edge: 0, rail: 0, other: 0 };
      e.gated++;
      by.set(h.stage, e);
      if (h.cue !== "edge" && h.visibleMs >= h.need) {
        continue;
      }
      e.short++;
      if (h.cue === "edge") {
        e.edge++;
      } else if (h.railMs > 0) {
        e.rail++;
      } else {
        e.other++;
      }
      const key = h.stage + "\u0000" + creditSources(h);
      const list = reads.get(key) ?? [];
      list.push(h);
      reads.set(key, list);
    }
  }
  if (by.size === 0) {
    return "No hits carry the gate's measured credit.\n";
  }
  const totals = [...by]
    .toSorted(([a], [b]) => stageOrder(a, b))
    .map(([st, e]) => [st, e.gated, e.short, pct(e.short, e.gated), e.edge, e.rail, e.other]);
  const sources = [...reads]
    .map(([key, hs]) => [...key.split("\u0000"), hs])
    .toSorted(([a, x], [b, y]) => stageOrder(a, b) || x.localeCompare(y))
    .map(([st, from, hs]) => {
      const worst = hs.toSorted((a, b) => a.visibleMs - b.visibleMs || a.creditMs - b.creditMs)[0];
      return [
        st,
        from,
        hs.length,
        fmt(median(hs.map((h) => h.visibleMs)) / 1000, 2),
        fmt(median(hs.map((h) => h.railMs)) / 1000, 2),
        [worst.visibleMs, worst.railMs, worst.creditMs, worst.need]
          .map((ms) => fmt(ms / 1000, 2))
          .join(" / "),
      ];
    });
  return (
    table(
      [
        "Stage",
        "Measured gated hits",
        "Short on screen",
        "Share",
        "Edge only",
        "Seen, short, with rail",
        "Seen, short, no rail",
      ],
      totals,
    ) +
    "\nGated hits are body contacts the stage gate let through (Vein and Cortex), counted only when the hit carries every measured credit field. Short on screen: the body's last unbroken on-screen stretch before the hit was shorter than the gate's need, or it was never on screen (edge only).\n\n" +
    table(
      [
        "Stage",
        "Rest of the credit from",
        "Short hits",
        "Median on screen s",
        "Median rail s",
        "Shortest: on screen / rail / credit / need s",
      ],
      sources,
    ) +
    "\nRail is edge-rail time inside the credited stretch. Shooter's tell is credit a shot took from the tell that fired it, before the shot existed. Earlier sight is an earlier on-screen stretch inside the same credited stretch. Each source is named because it was present, not as proof that it supplied the whole difference.\n"
  );
}

function dashSection(runs) {
  const by = new Map();
  for (const r of runs) {
    for (const s of r.stages) {
      const key = [s.stage, dominant(s.input)].join("\u0000");
      const e = by.get(key) ?? { min: 0, dashes: 0, stages: 0, used: 0 };
      e.min += activeMin(s);
      e.dashes += s.dashes ?? 0;
      e.stages++;
      e.used += (s.dashes ?? 0) > 0 ? 1 : 0;
      by.set(key, e);
    }
  }
  const rows = [...by]
    .toSorted(
      ([a], [b]) => stageOrder(a.split("\u0000")[0], b.split("\u0000")[0]) || a.localeCompare(b),
    )
    .map(([k, e]) => [
      ...k.split("\u0000"),
      e.dashes,
      fmt(e.dashes / (e.min || Number.NaN), 2),
      `${e.used}/${e.stages}`,
    ]);
  const anyRun = runs.filter((r) => (r.ev.dash ?? []).length > 0).length;
  return (
    table(["Stage", "Input", "DASHes", "Per min", "Stages with a DASH"], rows) +
    `\nRuns with any DASH: ${anyRun}/${runs.length} (${pct(anyRun, runs.length)}).\n`
  );
}

function wallSection(runs) {
  const by = new Map();
  for (const r of runs) {
    for (const s of r.stages) {
      if (s.rimS === undefined) {
        continue;
      }
      const e = by.get(s.stage) ?? { active: 0, rim: 0, wall: 0, hits: 0, rimHits: 0 };
      e.active += (s.feedS ?? 0) + (s.bossS ?? 0);
      e.rim += s.rimS ?? 0;
      e.wall += s.wallS ?? 0;
      e.hits += s.hits ?? 0;
      e.rimHits += s.rimHits ?? 0;
      by.set(s.stage, e);
    }
  }
  const rows = [...by]
    .toSorted(([a], [b]) => stageOrder(a, b))
    .map(([st, e]) => {
      const inner = Math.max(0, e.active - e.rim);
      return [
        st,
        pct(e.rim, e.active),
        pct(e.wall, e.active),
        fmt(e.rimHits / ((e.rim || Number.NaN) / 60), 2),
        fmt((e.hits - e.rimHits) / ((inner || Number.NaN) / 60), 2),
      ];
    });
  return (
    table(
      ["Stage", "Time at the rim", "Sliding on the wall", "Hits/min at rim", "Hits/min inside"],
      rows,
    ) +
    "\nRim: the player's edge within 150 units of the dish wall. Shares and rates are of all active stage time, feed and boss together; for Dish-only pacing use the band rows.\n"
  );
}

function bossSection(runs) {
  const by = new Map();
  for (const r of runs) {
    for (const b of r.ev.bossEnd ?? []) {
      const list = by.get(b.boss) ?? [];
      list.push(b);
      by.set(b.boss, list);
    }
  }
  const rows = [...by].map(([boss, list]) => {
    const offered = sum(list.map((b) => b.offered));
    const caught = sum(list.map((b) => b.caught));
    const missed = sum(list.map((b) => b.missed));
    const hits = new Map();
    for (const b of list) {
      for (const [k, n] of Object.entries(b.hits ?? {})) {
        inc(hits, k, n);
      }
    }
    return [
      boss,
      list.length,
      list.filter((b) => b.result === "devoured").length,
      list.filter((b) => b.result === "death").length,
      fmt(median(list.map((b) => b.dur))),
      fmt(median(list.map((b) => b.flipT ?? Number.NaN))),
      fmt(median(list.filter((b) => b.result === "devoured").map((b) => b.huntS))),
      `${caught}/${offered} (${pct(caught, offered)})`,
      missed,
      [...hits].map(([k, n]) => `${k} ${n}`).join(", ") || "–",
    ];
  });
  return table(
    [
      "Boss",
      "Fights",
      "Devoured",
      "Died",
      "Median length s",
      "Median to flip s",
      "Median Hunt s",
      "Caught/offered",
      "Expired",
      "Hits by source / linked body",
    ],
    rows,
  );
}

/** Only a tell that ran before a real release has a length or a readable time to report. */
function toldBeforeRelease(a) {
  return Number.isFinite(a.rel) && Number.isFinite(a.start) && a.rel > a.start;
}

function attackSection(runs) {
  const by = new Map();
  for (const r of runs) {
    for (const a of r.ev.attack ?? []) {
      const key = [a.stage, a.actor, a.kind].join("\u0000");
      const e = by.get(key) ?? { n: 0, hit: 0, nohit: 0, cancel: 0, warn: [], read: [] };
      e.n++;
      e[a.out === "hit" ? "hit" : a.out === "nohit" ? "nohit" : "cancel"]++;
      if (toldBeforeRelease(a)) {
        e.warn.push(a.rel - a.start);
        if (Number.isFinite(a.readMs)) {
          e.read.push(a.readMs);
        }
      }
      by.set(key, e);
    }
  }
  const rows = [...by]
    .toSorted(
      ([a], [b]) =>
        stageOrder(a.split("\u0000")[0], b.split("\u0000")[0]) || by.get(b).n - by.get(a).n,
    )
    .map(([k, e]) => [
      ...k.split("\u0000"),
      e.n,
      pct(e.hit, e.n),
      pct(e.nohit, e.n),
      pct(e.cancel, e.n),
      fmt(median(e.warn), 2),
      fmt(median(e.read), 0),
    ]);
  return (
    table(
      [
        "Stage",
        "Actor",
        "Attack",
        "Count",
        "Body contact ≤2 s",
        "No body contact",
        "Cancelled/other",
        "Median tell s",
        "Median readable tell ms",
      ],
      rows,
    ) +
    "\nBody contact ≤2 s: the attacker's own body touched the player within 2 s of the release. That is a time window, not proof the attack caused the hit. Projectile and hazard attacks (fans, pollen, volleys, scars) can never show one until the sim names the attack behind each projectile, so their No body contact share does not measure evasion. Tell and readable tell come only from tells that ran before a real release (cancelled, unresolved and tell-less releases are left out); readable tell is time the attacker's centre was on screen and clear of the thumb zones, not continuous warning credit.\n"
  );
}

function group(title, runs) {
  return [
    `## ${title}\n`,
    `### Runs\n`,
    runsSection(runs),
    `### Stage reached\n`,
    reachedSection(runs),
    `### Deaths by cause and band\n`,
    deathsSection(runs),
    `### Band split times\n`,
    splitsSection(runs),
    `### Hits per minute by source\n`,
    hitsSection(runs),
    `### Gate credit on body hits\n`,
    creditSection(runs),
    `### DASH use\n`,
    dashSection(runs),
    `### Wall versus interior\n`,
    wallSection(runs),
    `### Boss fights\n`,
    bossSection(runs),
    `### Attacks\n`,
    attackSection(runs),
  ].join("\n");
}

function groupBy(runs, key) {
  const m = new Map();
  for (const r of runs) {
    const k = key(r);
    m.set(k, [...(m.get(k) ?? []), r]);
  }
  return m;
}

export function render(runs, opts, dbPath, now = new Date()) {
  const out = [];
  const sessions = new Set(runs.map((r) => r.session));
  const testers = groupBy(runs, tester);
  const builds = groupBy(runs, (r) => r.build || "unknown");
  out.push(
    "# GIGAVIRUS playtest report\n",
    `Database \`${String(dbPath).replaceAll("`", "'")}\`, generated ${now.toISOString()}. ${runs.length} runs, ${sessions.size} sessions, ${testers.size} testers, ${builds.size} builds${opts.bots ? " (bot and debug runs included)" : " (bot and debug runs left out; --bots includes them)"}.\n`,
  );
  if (runs.length === 0) {
    out.push("No runs match.\n");
    return out.join("\n");
  }
  out.push(
    "## Builds\n",
    table(
      ["Build", "Tuning", "Runs", "Testers", "First run", "Last run"],
      [...builds].map(([b, rs]) => [
        b,
        [...new Set(rs.map((r) => r.tuning || "?"))].join(", "),
        rs.length,
        new Set(rs.map(tester)).size,
        rs[0].started_at.slice(0, 16),
        rs.at(-1).started_at.slice(0, 16),
      ]),
    ),
    "## Testers\n",
    table(
      ["Tester", "Runs", "Builds", "Device", "Initial viewport", "Input", "Best stage", "Attempts"],
      [...testers].map(([t, rs]) => [
        t,
        rs.length,
        new Set(rs.map((r) => r.build)).size,
        [...new Set(rs.map((r) => r.device || "unknown"))].join(", "),
        [...new Set(rs.map((r) => `${r.vw ?? r.svw}×${r.vh ?? r.svh}`))].join(", "),
        [...new Set(rs.map((r) => (r.touch ? "touch" : "mouse/keys")))].join(", "),
        rs
          .map((r) => r.reached ?? "")
          .toSorted(stageOrder)
          .at(-1) || "–",
        `${Math.min(...rs.map((r) => r.attempt ?? Infinity))}–${Math.max(...rs.map((r) => r.attempt ?? -Infinity))}`,
      ]),
    ),
  );
  if (!opts.only || opts.only === "all") {
    out.push(group(`All runs (${runs.length})`, runs));
  }
  if (!opts.only || opts.only === "builds") {
    for (const [b, rs] of builds) {
      out.push(group(`Build ${md(b)} (${rs.length} runs)`, rs));
    }
  }
  if (!opts.only || opts.only === "testers") {
    for (const [t, rs] of testers) {
      out.push(group(`Tester ${md(t)} (${rs.length} runs)`, rs));
    }
  }
  return out.join("\n");
}

if (import.meta.main) {
  const opts = parseArgs(process.argv.slice(2));
  const db = new DatabaseSync(opts.db, { readOnly: true });
  process.stdout.write(render(load(db, opts), opts, opts.db));
  db.close();
}
