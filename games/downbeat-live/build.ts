import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { build } from "vite-plus";
import { bundle as trainingRoom } from "../downbeat-training/bundle.ts";

/** Bundles everything into one HTML file that runs from disk with no network. */
const at = (path: string) => fileURLToPath(new URL(path, import.meta.url));
const output = at("downbeat-live.html");

const training = await trainingRoom();

const result = await build({
  configFile: false,
  root: at("."),
  logLevel: "warn",
  plugins: [
    {
      name: "training",
      resolveId: (id: string) => (id === "virtual:training" ? id : null),
      load: (id: string) =>
        id === "virtual:training" ? `export default ${JSON.stringify(training)};` : null,
    },
  ],
  build: {
    write: false,
    minify: true,
    target: "es2022",
    modulePreload: false,
    rolldownOptions: {
      input: at("src/main.ts"),
      output: { format: "es", codeSplitting: false },
    },
  },
});
const [bundle] = Array.isArray(result) ? result : [result];
if (!("output" in bundle) || bundle.output.length !== 1) {
  throw new Error("Expected one script and nothing else");
}
const { code } = bundle.output[0];
const [shell, style] = await Promise.all(
  ["index.html", "src/style.css"].map((path) => readFile(at(path), "utf8")),
);
const html = shell
  .replace("/* STYLE */", () => style)
  .replace("/* SCRIPT */", () => code.replaceAll(/<\/script/gi, String.raw`<\/script`));

if (process.argv.includes("--check")) {
  if ((await readFile(output, "utf8")) !== html) {
    throw new Error("downbeat-live.html is out of date. Run: pnpm --filter downbeat-live build");
  }
} else {
  await writeFile(output, html);
}
