import { Effect, Schema, Stream } from "effect";
import { Command, Component, Mount, Router, UiSchema } from "effect/ui";
import { Html, HtmlSubscription } from "effect/ui/html";
import { Icon } from "../components/Icon.ts";
import type { Game } from "../domain/game.ts";
import { dated, find, page, title } from "../domain/games.ts";
import { AppRoute } from "../routes.ts";

const GameMessage = UiSchema.TaggedEnum({
  ClickedExpand: {},
  PressedEscape: {},
});

const Navigation = Router.navigable(AppRoute);

/**
 * What a game's page does in the browser itself: it keeps the keys, the presses and the sound with
 * the game, and fits a game made at one fixed size. The classic games do not reflow, so each runs at
 * the size it was made for and is scaled to its frame.
 */
const Screen = Mount.make(
  "Screen",
  {
    args: {
      full: Schema.Boolean,
      fit: Schema.NullOr(Schema.Tuple([Schema.Number, Schema.Number])),
    },
  },
  (page: HTMLElement, args, changes) =>
    Effect.scoped(
      Effect.gen(function* () {
        const monitor = page.querySelector<HTMLElement>(".monitor");
        const frame = page.querySelector("iframe");
        if (monitor === null || frame === null) return Component.noop;
        const ctrl = new AbortController();
        const { signal } = ctrl;
        let { full } = args;
        // Phaser, which the modern games are made with, also listens for presses on the top window
        // when it can reach it, and takes a press anywhere on the site for a press in the game. So
        // while a game is open, the site's own presses stop at the document.
        for (const type of ["mousedown", "mouseup", "touchstart", "touchend", "touchcancel"]) {
          document.addEventListener(type, (event) => event.stopPropagation(), { signal });
        }
        // The keys go to the game after a click or a tap on the expand button. After Enter or
        // Space they stay on the button, so the key that pressed it never reaches the game.
        let keyed = false;
        page.addEventListener("keydown", () => (keyed = true), { capture: true, signal });
        page.addEventListener("pointerdown", () => (keyed = false), { capture: true, signal });
        // A game stops its sound when it loses the focus, and an iPhone takes half a second to stop
        // and start it, which is heard. So a press on the site's own controls leaves the focus
        // with the game.
        page.addEventListener(
          "mousedown",
          (event) => {
            if (event.target instanceof Element && event.target.closest("a,button") !== null) {
              event.preventDefault();
            }
          },
          { signal },
        );
        if (args.fit !== null) {
          const [width, height] = args.fit;
          const fit = () => {
            const k = Math.min(monitor.clientWidth / width, monitor.clientHeight / height);
            frame.style.transform = `translate(-50%,-50%) scale(${k})`;
          };
          const sizes = new ResizeObserver(fit);
          sizes.observe(monitor);
          signal.addEventListener("abort", () => sizes.disconnect());
          fit();
        }
        yield* Effect.addFinalizer(() => Effect.sync(() => ctrl.abort()));
        yield* Stream.runForEach(changes, (next) =>
          Effect.sync(() => {
            if (next.full === full) return;
            full = next.full;
            // Safari takes the focus from a game that has it before giving it back.
            if (!keyed && !frame.contentDocument?.hasFocus()) frame.focus();
          }),
        );
        return Component.noop;
      }),
    ),
);

/**
 * What a touch screen is told under a classic game: what it was made for, and where its remake
 * is. The styles show it there alone.
 */
const Note = <M>(h: Html.H<M>, game: Game) => {
  const remake = game.remake === undefined ? undefined : find(game.remake);
  return h.p
    .class("made")
    .children(
      h.span(
        `Made in ${game.published?.slice(0, 4)} for a desktop with a ${game.controls.join(" and ")}.`,
      ),
      remake && " ",
      remake &&
        h.span.children(
          "Try the remake, ",
          h.a.attr("href", page(remake)).children(title(remake)),
          ".",
        ),
    );
};

/**
 * What a game's frame must be allowed beyond what any page of the site already is. Sound, full
 * screen and gamepads are not on the list, because the games are served from the site's own
 * address. Chrome no longer lets a page listen for its unloading unless it is told to here and in
 * public/_headers. Firefox does not know the name and warns about it in its console, so the page
 * gives it only to a browser that lists it. The built file is the same for all, and always has it.
 */
const allowed = ({ unloads }: Game) => {
  if (!unloads) return undefined;
  if (typeof document === "undefined") return "unload";
  const { featurePolicy } = document as { featurePolicy?: { features(): Array<string> } };
  return featurePolicy?.features().includes("unload") ? "unload" : undefined;
};

/**
 * A game's page: the site around the game's own build, which runs in a frame at the address
 * _data/games.json gives it.
 */
export const GamePage = Html.component({
  name: "GamePage",
  props: Schema.Struct({ slug: Schema.String }),
  model: Schema.Struct({
    /** The game fills the browser's window. */
    full: Schema.Boolean,
    /** The page has just opened, and grows out of the card that was clicked. */
    opening: Schema.Boolean,
  }),
  message: GameMessage,
}).make({
  init: () => ({ full: false, opening: true }),
  update: {
    ClickedExpand: ($) => $.evolve({ full: (full) => !full, opening: false }),
    // Escape collapses the game first, and leaves it after that. It gets here only while the keys
    // are with the page: a game that has them keeps its Escape, which may pause it or close a menu.
    PressedEscape: ($) => {
      if ($.model.full) return $.evolve({ full: false });
      return $.run(Navigation.Home.push(undefined, { scroll: false }).pipe(Command.asNoop));
    },
  },
  subscriptions: () => [
    HtmlSubscription.onDocument("keydown", ({ key }) =>
      key === "Escape" ? GameMessage.PressedEscape() : undefined,
    ),
  ],
  view: (h, model) => {
    const game = find(h.props.slug);
    if (game === undefined) return h.main();
    const { size: fit } = game;
    const name = title(game);
    const date = dated(game);
    return h.main
      .class(
        "console",
        model.full ? "focus" : model.opening && "launch",
        fit !== undefined && "fixed",
      )
      .onMount(Screen({ full: model.full, fit: fit ?? null }))
      .children(
        h.div.class("gamebar", game.alpha && "stamped", name.length > 12 && "long").children(
          h.a
            .class("icon")
            .attr("href", AppRoute.Home.href())
            // The way back puts the cards where they were (travel.ts), not at the top.
            .attr("data-scroll", "false")
            .attr("aria-label", "Back to games")
            .children(Icon(h, "arrow-left", 20)),
          h.h1.style({ "--n": String(name.length) }).children(name),
          game.alpha && h.span.class("stamp").children("Alpha"),
          date && h.time.class("date").attr("datetime", date.stamp).children(date.label),
          h.div.class("tools").children(
            h.button
              .class("icon")
              .attrs({
                type: "button",
                "aria-label": model.full ? "Collapse the game" : "Expand the game",
              })
              .on("click", GameMessage.ClickedExpand())
              .children(Icon(h, model.full ? "shrink" : "expand", 19)),
          ),
        ),
        h.div
          .class("monitor")
          .style(fit === undefined ? {} : { "--w": String(fit[0]), "--h": String(fit[1]) })
          .children(
            h.iframe.attrs({
              src: game.address,
              title: game.title,
              allow: allowed(game),
              ...(fit === undefined
                ? {}
                : { width: String(fit[0]), height: String(fit[1]), scrolling: "no" }),
            }),
          ),
        game.era === "classic" && game.published !== null && Note(h, game),
      );
  },
});
