/** Rasterises US state shapes (Census data via us-atlas) into the map the game paints at runtime. */
import { readFile, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { geoAlbersUsa, geoPath } from "d3-geo";
import { PNG } from "pngjs";
import { feature } from "topojson-client";

const WIDTH = 256;
const HEIGHT = 160;

const atlas = JSON.parse(
  await readFile(createRequire(import.meta.url).resolve("us-atlas/states-10m.json"), "utf8"),
);
const { features } = feature(atlas, atlas.objects.states);
const projection = geoAlbersUsa().fitExtent(
  [
    [2, 2],
    [WIDTH - 2, HEIGHT - 6],
  ],
  { type: "FeatureCollection", features },
);

function rings(shape) {
  const found = [];
  const context = {
    moveTo: (x, y) => found.push([[x, y]]),
    lineTo: (x, y) => found.at(-1).push([x, y]),
    closePath: () => {},
    arc: () => {},
  };
  geoPath(projection, context)(shape);
  return found;
}

function inside(shape, x, y) {
  let hit = false;
  for (const ring of shape) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i];
      const [xj, yj] = ring[j];
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) {
        hit = !hit;
      }
    }
  }
  return hit;
}

const png = new PNG({ width: WIDTH, height: HEIGHT });
const states = [];
for (const shape of features) {
  const outline = rings(shape);
  if (outline.length === 0) {
    continue;
  }
  const index = states.length + 1;
  states.push(shape.properties.name);
  const xs = outline.flat().map(([x]) => x);
  const ys = outline.flat().map(([, y]) => y);
  for (let y = Math.floor(Math.min(...ys)); y <= Math.max(...ys); y++) {
    for (let x = Math.floor(Math.min(...xs)); x <= Math.max(...xs); x++) {
      if (inside(outline, x + 0.5, y + 0.5)) {
        png.data.set([index, index, index, 255], (y * WIDTH + x) * 4);
      }
    }
  }
}

await writeFile(new URL("../public/art/us-states.png", import.meta.url), PNG.sync.write(png));
await writeFile(
  new URL("../src/content/us-map.json", import.meta.url),
  `${JSON.stringify({ width: WIDTH, height: HEIGHT, states }, null, 2)}\n`,
);
