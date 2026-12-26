// Writes src/show/lines.blood from public/audio/manifest.json, so the game knows how long each of the
// narrator's lines lasts without asking the page: pnpm lines. `pnpm test` fails when it is out of date.
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { game } from "./toolchain.mjs";

const PREFIX = "narrator.";
const file = join(game, "src/show/lines.blood");

export function lines() {
  const { events, groups, details } = JSON.parse(
    readFileSync(join(game, "public/audio/manifest.json"), "utf8"),
  );
  const seconds = (name) => details[events[name].files[0]].duration.toFixed(2);
  const grouped = new Set(Object.values(groups).flat());
  const rows = [];
  for (const [group, names] of Object.entries(groups)) {
    names.forEach((name, i) => {
      if (name !== `${group}.${i + 1}`) {
        throw new Error(`${name} should be called ${group}.${i + 1}`);
      }
      rows.push({ group: group.slice(PREFIX.length), name, seconds: seconds(name) });
    });
  }
  // A duck's own lines: narrator.duck.<duck>.arrive and .defeat.
  for (const name of Object.keys(events)) {
    if (name.startsWith(PREFIX) && !grouped.has(name)) {
      const [, , duck, moment] = name.split(".");
      if (!duck || !["arrive", "defeat"].includes(moment)) {
        throw new Error(`${name} is in no group and is not a duck's line`);
      }
      rows.push({ group: `duck.${duck}.${moment}`, name, seconds: seconds(name) });
    }
  }
  const body = rows
    .map(
      (row) => `    Line { group: "${row.group}", name: "${row.name}", seconds: ${row.seconds} }`,
    )
    .join("\n");
  return `namespace show

// Written by scripts/lines.mjs from public/audio/manifest.json. Change that, then run pnpm lines.

/// One recorded line of the narrator's. Lines that suit the same moment share a group.
pub struct Line {
    pub group: str
    pub name: str
    pub seconds: f32
}

pub const LINES: [Line; ${rows.length}] = [
${body}
]
`;
}

if (process.argv[1] === import.meta.filename) {
  writeFileSync(file, lines());
  process.stdout.write(`${file}\n`);
}
