// The last step of the build: the files that are not pages. The site's own server entry, which
// vite build leaves in dist-server/, answers for the feed and the sitemap, and each answer is
// written into dist/ beside the pages.
import { rmSync, writeFileSync } from "node:fs";
import * as path from "node:path";
import { pathToFileURL } from "node:url";

const site = path.resolve(import.meta.dirname, "..");
const server = path.join(site, "dist-server");
const { handler, dispose } = await import(pathToFileURL(path.join(server, "index.js")).href);

for (const file of ["feed.xml", "sitemap.xml"]) {
  const response: Response = await handler(new Request(`https://sylverstudios.dev/${file}`));
  if (response.status !== 200) {
    throw new Error(`/${file} answered ${response.status}`);
  }
  writeFileSync(path.join(site, "dist", file), await response.text());
}
await dispose();
rmSync(server, { recursive: true, force: true });
process.stdout.write("feed.xml and sitemap.xml written\n");
