import { Effect, Layer } from "effect";
import { Router } from "effect/ui";
import { BrowserRouter, HtmlHydrate } from "effect/ui/html";
import { App } from "./App.ts";
import { AppRoute } from "./routes.ts";
import { install } from "./travel.ts";

// A page also answers at its old address ending in .html or in a slash. The page itself knows
// only one address, so the address bar is brought in line with it before anything reads it.
const { pathname, search, hash } = location;
const plain = pathname.replace(/(?:\/index)?\.html$/, "").replace(/(.)\/$/, "$1");
if (plain !== pathname) {
  history.replaceState(history.state, "", plain + search + hash);
}

// Every page is rendered to HTML at build time. Here the same components take over that HTML:
// links to other pages then change the page in place, and the pool keeps flowing across them.
const state = JSON.parse(document.getElementById("state")!.textContent!);

install();

HtmlHydrate.hydrate(App, Router.props(AppRoute), document.getElementById("app")!, state).pipe(
  Layer.provide(BrowserRouter.layer({ routes: AppRoute })),
  Layer.launch,
  Effect.runFork,
);

// A browser that failed to fetch a page's chunk once will not try again. Loading the address afresh does.
window.addEventListener("vite:preloadError", () => location.reload());
