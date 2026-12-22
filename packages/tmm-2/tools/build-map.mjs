/** Rasterises US state shapes (Census data via us-atlas) into the map the game paints at runtime. */
import { readFile, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { geoAlbersUsa, geoPath } from "d3-geo";
import { PNG } from "pngjs";
import { feature } from "topojson-client";

const WIDTH = 256;
const HEIGHT = 160;

const CITIES = [
  ["Queens", "NY", -73.8, 40.7],
  ["Cincinnati", "OH", -84.5, 39.1],
  ["Las Vegas", "NV", -115.1, 36.2],
  ["Miami", "FL", -80.2, 25.8],
  ["Chicago", "IL", -87.7, 41.8],
  ["Dallas", "TX", -96.8, 32.8],
  ["Los Angeles", "CA", -118.2, 34.1],
  ["Charlotte", "NC", -80.8, 35.2],
  ["Denver", "CO", -105, 39.7],
  ["Seattle", "WA", -122.3, 47.6],
  ["New Orleans", "LA", -90.1, 30],
  ["Minneapolis", "MN", -93.3, 45],
  ["Phoenix", "AZ", -112.1, 33.4],
  ["Kansas City", "MO", -94.6, 39.1],
  ["Atlanta", "GA", -84.4, 33.7],
  ["Boise", "ID", -116.2, 43.6],
  ["Pittsburgh", "PA", -80, 40.4],
  ["Houston", "TX", -95.4, 29.8],
  ["Salt Lake City", "UT", -111.9, 40.8],
  ["Omaha", "NE", -96, 41.3],
  ["Bangor", "ME", -68.8, 44.8],
  ["Nashville", "TN", -86.8, 36.2],
  ["San Francisco", "CA", -122.2, 37.8],
  ["Tulsa", "OK", -96, 36.1],
  ["Fargo", "ND", -97, 46.9],
  ["Albuquerque", "NM", -106.6, 35.1],
  ["Detroit", "MI", -83.3, 42.4],
  ["Billings", "MT", -108.5, 45.8],
  ["Tampa", "FL", -82, 28.3],
  ["Little Rock", "AR", -92.3, 34.7],
  ["Portland", "OR", -121.5, 44.5],
  ["El Paso", "TX", -104.5, 31.3],
  ["Cheyenne", "WY", -106.5, 42.6],
  ["Anchorage", "AK", -150, 62],
  ["Honolulu", "HI", -156.8, 20.6],
  ["Jackson", "MS", -89.6, 32.6],
];

const STATE_NAMES = {
  NY: "New York",
  OH: "Ohio",
  NV: "Nevada",
  FL: "Florida",
  IL: "Illinois",
  TX: "Texas",
  CA: "California",
  NC: "North Carolina",
  CO: "Colorado",
  WA: "Washington",
  LA: "Louisiana",
  MN: "Minnesota",
  AZ: "Arizona",
  MO: "Missouri",
  GA: "Georgia",
  ID: "Idaho",
  PA: "Pennsylvania",
  UT: "Utah",
  NE: "Nebraska",
  ME: "Maine",
  TN: "Tennessee",
  OK: "Oklahoma",
  ND: "North Dakota",
  NM: "New Mexico",
  MI: "Michigan",
  MT: "Montana",
  AR: "Arkansas",
  OR: "Oregon",
  WY: "Wyoming",
  AK: "Alaska",
  HI: "Hawaii",
  MS: "Mississippi",
};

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

const cities = CITIES.map(([name, code, lon, lat]) => {
  const [cx, cy] = projection([lon, lat]);
  const home = states.indexOf(STATE_NAMES[code]) + 1;
  const land = [];
  for (let y = Math.round(cy) - 4; y <= cy + 4; y++) {
    for (let x = Math.round(cx) - 4; x <= cx + 4; x++) {
      const state = png.data[(y * WIDTH + x) * 4];
      if (home && state === home) {
        land.push({ x, y, state, far: Math.hypot(x - cx, y - cy) });
      }
    }
  }
  const spot = land.sort((a, b) => a.far - b.far)[0];
  if (!spot) {
    throw new Error(`${name} is not in ${STATE_NAMES[code]}`);
  }
  return { name: `${name}, ${code}`, x: spot.x, y: spot.y, state: spot.state };
});

await writeFile(new URL("../public/art/us-states.png", import.meta.url), PNG.sync.write(png));
await writeFile(
  new URL("../src/content/us-map.json", import.meta.url),
  `${JSON.stringify({ width: WIDTH, height: HEIGHT, states, cities }, null, 2)}\n`,
);
