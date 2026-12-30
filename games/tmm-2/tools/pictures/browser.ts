import { execFileSync } from "node:child_process";
import { once } from "node:events";
import { readdir, readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, join } from "node:path";
import { chromium } from "playwright-core";
import type { Browser } from "playwright-core";

/** Where stopwatch.ts asks for all the pictures at once. */
export const PACK = "/pictures.json";
const TYPES = new Map([
  [".html", "text/html"],
  [".js", "text/javascript"],
  [".css", "text/css"],
  [".png", "image/png"],
  [".xml", "text/xml"],
  [".json", "application/json"],
  [".mp3", "audio/mpeg"],
]);

/** Every picture of a build in one file, by its address. The browser is far quicker with one than with a thousand. */
async function packed(dist: string): Promise<Buffer> {
  const files = (await readdir(dist, { recursive: true })).filter((file) => file.endsWith(".png"));
  const pictures = files.map(async (file) => {
    const body = await readFile(join(dist, file), "base64");
    return [`/${file}`, `data:image/png;base64,${body}`] as const;
  });
  return Buffer.from(JSON.stringify(Object.fromEntries(await Promise.all(pictures))));
}

/** Serves a build of the game from memory, but for what `hides` says is missing. */
export async function serve(
  dist: string,
  hides: (path: string) => boolean = () => false,
): Promise<{ url: string; close: () => void }> {
  const files = new Map<string, Promise<Buffer>>();
  const read = (path: string): Promise<Buffer> =>
    path === PACK ? packed(dist) : readFile(join(dist, path));
  const server = createServer((request, response) => {
    const { pathname } = new URL(request.url ?? "/", "http://localhost");
    const path = pathname === "/" ? "/index.html" : pathname;
    const file = files.get(path) ?? read(path);
    files.set(path, file);
    (hides(pathname) ? Promise.reject(new Error("hidden")) : file).then(
      (body) =>
        response
          .writeHead(200, { "content-type": TYPES.get(extname(path)) ?? "text/plain" })
          .end(body),
      () => response.writeHead(404).end(),
    );
  });
  await once(server.listen(0, "127.0.0.1"), "listening");
  const address = server.address();
  const port = typeof address === "object" ? address?.port : address;
  return { url: `http://127.0.0.1:${port}/`, close: () => void server.close() };
}

/** Opens a browser that draws without a graphics card. */
export const launch = (): Promise<Browser> =>
  chromium.launch({
    executablePath: execFileSync("which", [process.env["CHROMIUM_BIN"] ?? "chromium"], {
      encoding: "utf8",
    }).trim(),
    args: ["--no-sandbox", "--enable-unsafe-swiftshader"],
  });
