// pnpm pictures: takes pictures of named scenes, or compares two builds of them.
import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { availableParallelism, tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { PNG } from "pngjs";
import type { Rect } from "../../src/layout.ts";
import {
  count,
  idsOf,
  matching,
  Mistake,
  names,
  print,
  progress,
  read,
  start,
  took,
} from "../command.ts";
import { bundle } from "../simulate/bundle.ts";
import { buildHere, buildOf, commitOf, OUT } from "./builds.ts";
import { launch } from "./browser.ts";
import { SCENES } from "./scenes.ts";
import type { Scene, SceneId } from "./scenes.ts";
import { arrange, difference, draw, part } from "./sheets.ts";
import type { Tile } from "./sheets.ts";
import { shoot } from "./shoot.ts";
import type { Shot, Taken } from "./shoot.ts";
import { sizeOf, SIZES } from "./sizes.ts";
import type { Size } from "./sizes.ts";

const IDS = idsOf(SCENES);
/** The names of the pictures and sheets this makes. */
const OURS = new RegExp(`^(sheet-.+|(${IDS.join("|")})-\\d+x\\d+.*)\\.png$`);
const PARTS = ["cash", "trump", "era", "map", "shop", "dock", "cronies", "ticker"] as const;

/** Chromium keeps two processors busy with a single page, so more pages at a time would only wait for each other. */
const JOBS = Math.max(1, Math.floor(availableParallelism() / 2));

const HELP = `Takes pictures of named scenes of the game as it is in this folder, and lays them out on labeled sheets.

  pnpm pictures era-casinos story             two scenes, at every size
  pnpm pictures "era-*" --sizes 390x760       everything that begins with era-, on one phone
  pnpm pictures --against main                every scene, before and after, with what differs counted
  pnpm pictures finale --crop shop --zoom 4   only the shop, every pixel of the game four wide

Options
  --sizes <a,b>     ${SIZES.join(", ")}, or any other, as 768x1024@2 (those four)
  --against <ref>   compares with another build: main, or any commit, branch or tag
  --by <what>       a sheet for each "scene" or for each "size" (scene, or size if there is only one)
  --crop <part>     ${PARTS.join(", ")}, or x,y,width,height in the game's own pixels
  --zoom <n>        how many pixels wide each of the game's own is on a sheet (2, or 4 with --crop)
  --out <folder>    where it all goes (tools/out/pictures)
  --jobs <n>        pages at a time (one for every two processors, here ${JOBS})
  --list            only says what scenes there are
  --check           only sees that every scene comes up, and takes no pictures
  --play-saves      plays a good game again, and saves it halfway through each era for the scenes to start from
`;

const every: Readonly<Record<SceneId, Scene>> = SCENES;

function list(): void {
  const width = Math.max(...IDS.map((id) => id.length));
  for (const id of IDS) {
    print(`${id.padEnd(width)}  ${every[id].about}`);
  }
}

/** The part of the screen that somebody asked for. It is somewhere else at every size. */
function cropper(asked: string | undefined): (size: Size) => Rect | null {
  if (asked === undefined) {
    return () => null;
  }
  const named = PARTS.find((each) => each === asked);
  if (named) {
    return ({ spots }) => spots[named];
  }
  const [x, y, width, height] = asked.split(",").map(Number);
  if (x === undefined || y === undefined || !width || !height || Number.isNaN(x + y)) {
    throw new Mistake(`--crop takes ${PARTS.join(", ")} or x,y,width,height, not "${asked}".`);
  }
  return () => ({ x, y, width, height });
}

async function playSaves(): Promise<void> {
  const folder = await mkdtemp(join(tmpdir(), "tmm2-"));
  try {
    const file = await bundle(join(import.meta.dirname, "play.ts"), folder);
    execFileSync(process.execPath, [file, join(import.meta.dirname, "saves")], {
      stdio: "inherit",
    });
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}

void start(async () => {
  const { values, positionals } = read(
    {
      sizes: { type: "string", default: SIZES.join() },
      against: { type: "string" },
      by: { type: "string" },
      crop: { type: "string" },
      zoom: { type: "string" },
      out: { type: "string", default: join(OUT, "pictures") },
      jobs: { type: "string", default: String(JOBS) },
      list: { type: "boolean", default: false },
      check: { type: "boolean", default: false },
      "play-saves": { type: "boolean", default: false },
    },
    HELP,
  );
  if (values.list) {
    list();
    return;
  }
  if (values["play-saves"]) {
    await playSaves();
    return;
  }
  const from = performance.now();
  const scenes = matching("scene", positionals, IDS);
  const sizes = names(values.sizes).map(sizeOf);
  const crop = cropper(values.crop);
  const zoom = count("zoom", values.zoom ?? (values.crop === undefined ? "2" : "4"));
  const jobs = count("jobs", values.jobs);
  const by = values.by ?? (sizes.length === 1 ? "size" : "scene");
  if (by !== "scene" && by !== "size") {
    throw new Mistake(`--by takes scene or size, not "${by}".`);
  }
  const reference = values.against === undefined ? null : commitOf(values.against);
  const here = await buildHere();
  const there = reference && (await buildOf(reference.sha));

  const wanted = scenes.flatMap((scene) => sizes.map((size) => ({ scene, size })));
  const shots = wanted.flatMap((each): ReadonlyArray<Shot> => [
    ...(there ? [{ ...each, dist: there }] : []),
    { ...each, dist: here },
  ]);
  const far = progress("");
  const taken = await shoot(shots, {
    jobs,
    looks: !values.check,
    done: (_, done) => far.show(done, shots.length),
  });
  far.end();
  const failed = taken.filter(({ problem }) => problem !== undefined);
  const find = (dist: string, scene: SceneId, size: Size): Taken | undefined =>
    taken.find((each) => each.dist === dist && each.scene === scene && each.size === size);

  if (!values.check) {
    const out = resolve(values.out);
    await mkdir(out, { recursive: true });
    // What the last run left, and nothing else that somebody may keep there.
    const old = (await readdir(out)).filter((file) => OURS.test(file));
    await Promise.all(old.map((file) => rm(join(out, file))));
    /** Tiles that belong next to each other, by the sheet they go on. */
    const sheets = new Map<string, Array<ReadonlyArray<Tile>>>();
    const put = (scene: SceneId, size: Size, tiles: ReadonlyArray<Tile>): void => {
      const name = by === "scene" ? scene : size.name;
      sheets.set(name, [...(sheets.get(name) ?? []), tiles]);
    };
    let differing = 0;
    for (const { scene, size } of wanted) {
      const { picture: after } = find(here, scene, size) ?? {};
      const { picture: before } = (there && find(there, scene, size)) || {};
      if (!after || (there && !before)) {
        continue;
      }
      const name = `${scene} ${size.name}`;
      const cut = (picture: PNG): PNG => part(picture, size, zoom, crop(size));
      const now = PNG.sync.read(after);
      await writeFile(join(out, `${scene}-${size.name}${there ? "-after" : ""}.png`), after);
      if (!before) {
        put(scene, size, [{ label: name, picture: cut(now) }]);
        continue;
      }
      await writeFile(join(out, `${scene}-${size.name}-before.png`), before);
      const was = PNG.sync.read(before);
      const { pixels, share, box, picture } = difference(was, now, size);
      if (!box) {
        continue;
      }
      differing += 1;
      const { x, y, width, height } = box;
      const what = `${pixels} pixels differ, ${(share * 100).toFixed(2)}%, in ${x},${y},${width},${height}`;
      print(`${name}: ${what}`);
      put(scene, size, [
        { label: `${name} before`, picture: cut(was) },
        { label: "after", picture: cut(now) },
        { label: what, picture: cut(picture) },
      ]);
    }
    if (reference) {
      const compared =
        wanted.length - new Set(failed.map((each) => `${each.scene} ${each.size.name}`)).size;
      print(`${differing} of ${compared} pictures differ from ${reference.title}.\n`);
    }
    const browser = await launch();
    try {
      for (const [name, tiles] of sheets) {
        const pages = arrange(tiles);
        for (const [i, rows] of pages.entries()) {
          const page = pages.length > 1 ? `-${i + 1}` : "";
          const about = IDS.find((id) => id === name);
          const title = [
            `${name}${page && `, ${i + 1} of ${pages.length}`}`,
            ...(about ? [every[about].about] : []),
            ...(reference ? [`before is ${reference.title}`] : []),
          ].join(" - ");
          const file = join(out, `sheet-${name}${page}.png`);
          await writeFile(file, await draw(browser, title, rows));
          print(file);
        }
      }
    } finally {
      await browser.close();
    }
    print();
  }
  for (const { scene, size, dist, problem } of failed) {
    process.stderr.write(
      `FAILED ${scene} at ${size.name}${dist === there ? " (before)" : ""}: ${problem}\n`,
    );
  }
  const verb = values.check ? "came up" : "taken";
  print(
    `${taken.length - failed.length} of ${taken.length} ${verb} in ${took(performance.now() - from)}.`,
  );
  process.exitCode = failed.length > 0 ? 1 : 0;
});
