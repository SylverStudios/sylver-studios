// Opens and closes Chrome once before a game's browser tests. The first start on a CI machine reads
// about 200 MB from a disk that is sometimes slow, which took longer than a test waits for Chrome.
import { execFile } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";

const LIMIT_MS = 120_000;
const PAGE = `data:text/html,<script>
  document.createElement("canvas").getContext("webgl");
  new AudioContext();
</script>`;

const profile = await mkdtemp(join(tmpdir(), "warm-chrome-"));
const start = performance.now();
try {
  await promisify(execFile)(
    process.env.CHROMIUM_BIN || "chromium",
    [
      "--headless",
      "--no-sandbox",
      "--disable-background-networking",
      "--enable-unsafe-swiftshader",
      `--user-data-dir=${profile}`,
      "--dump-dom",
      PAGE,
    ],
    { timeout: LIMIT_MS },
  );
  process.stdout.write(`Chrome opened and closed in ${Math.round(performance.now() - start)} ms\n`);
} finally {
  await rm(profile, { recursive: true, force: true, maxRetries: 5 });
}
