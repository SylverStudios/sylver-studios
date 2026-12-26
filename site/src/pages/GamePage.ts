import { Effect, Queue, Schema, Stream } from "effect";
import { Command, Mount, Router, UiSchema } from "effect/ui";
import { Html, HtmlSubscription } from "effect/ui/html";
import { Icon } from "../components/Icon.ts";
import type { Game, Line } from "../domain/game.ts";
import { dated, find, page, title } from "../domain/games.ts";
import { AppRoute } from "../routes.ts";

const GameMessage = UiSchema.TaggedEnum({
  ClickedFullScreen: {},
  LeftFullScreen: {},
  PressedEscape: {},
});

const Navigation = Router.navigable(AppRoute);

/**
 * What a game's page needs from the browser itself: real full screen, and the fit of a game made
 * at one fixed size. The 2019 games do not reflow, so each runs at the size it was made for and is
 * scaled to its frame. Reports when the visitor leaves full screen by the browser's own means.
 */
const Screen = Mount.makeStream(
  "Screen",
  {
    args: {
      full: Schema.Boolean,
      fit: Schema.NullOr(Schema.Tuple([Schema.Number, Schema.Number])),
    },
  },
  (page: HTMLElement, args, changes) =>
    Stream.callback<"left">(
      Effect.fnUntraced(function* (queue) {
        const monitor = page.querySelector<HTMLElement>(".monitor");
        const frame = page.querySelector("iframe");
        if (monitor === null || frame === null) return;
        const ctrl = new AbortController();
        const { signal } = ctrl;
        let { full } = args;
        // Phaser, which the modern games are made with, also listens for presses on the top window
        // when it can reach it, and takes a press anywhere on the site for a press in the game. So
        // while a game is open, the site's own presses stop at the document.
        for (const type of ["mousedown", "mouseup", "touchstart", "touchend", "touchcancel"]) {
          document.addEventListener(type, (event) => event.stopPropagation(), { signal });
        }
        // The keys go to the game after a click or a tap on the full screen button. After Enter or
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
        document.addEventListener(
          "fullscreenchange",
          () => {
            if (document.fullscreenElement === null && full) Queue.offerUnsafe(queue, "left");
          },
          { signal },
        );
        yield* Effect.addFinalizer(() =>
          Effect.sync(() => {
            ctrl.abort();
            if (document.fullscreenElement === page) void document.exitFullscreen();
          }),
        );
        yield* Stream.runForEach(changes, (next) =>
          Effect.sync(() => {
            if (next.full === full) return;
            full = next.full;
            // Where the browser cannot go full screen (an iPhone), the page fills the window instead.
            if (full) void page.requestFullscreen?.().catch(() => {});
            else if (document.fullscreenElement !== null) void document.exitFullscreen();
            // Safari takes the focus from a game that has it before giving it back.
            if (!keyed && !frame.contentDocument?.hasFocus()) frame.focus();
          }),
        ).pipe(Effect.forkScoped);
      }),
    ),
);

/** The lines of a game's controls. In a line's text, [Space] is a key to press. */
const Keys = <M>(h: Html.H<M>, lines: ReadonlyArray<Line>, on: "desktop" | "mobile") =>
  lines.map((line, i) =>
    h.span
      .key(`${on}-${i}`)
      .class(on)
      .children(
        line.icon !== undefined && Icon(h, line.icon, 17),
        line.text
          .split(/\[([^\]]+)\]/)
          .map((part, at) => ({ part, pressed: at % 2 === 1 }))
          .filter(({ part }) => part !== "")
          .map(({ part, pressed }) => (pressed ? h.kbd(part) : h.span(part))),
      ),
  );

/**
 * What a touch screen is told under an archive game, in place of its controls: what it was made
 * for, and where its remake is. The styles show it there alone.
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
 * A game's page: the site around the game's own build, which runs in a frame at the address
 * _data/games.json gives it.
 */
export const GamePage = Html.component({
  name: "GamePage",
  props: Schema.Struct({ slug: Schema.String }),
  model: Schema.Struct({
    full: Schema.Boolean,
    /** The page has just opened, and grows out of the card that was clicked. */
    opening: Schema.Boolean,
  }),
  message: GameMessage,
}).make({
  init: () => ({ full: false, opening: true }),
  update: {
    ClickedFullScreen: ($) => $.evolve({ full: (full) => !full, opening: false }),
    LeftFullScreen: ($) => $.evolve({ full: false }),
    // Escape leaves full screen first, and the game after that.
    PressedEscape: ($) => {
      if ($.model.full) return $.evolve({ full: false });
      const back = find($.props.slug)?.era === "archive" ? Navigation.GameArchive : Navigation.Home;
      return $.run(back.push(undefined, { scroll: false }).pipe(Command.asNoop));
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
    const { size: fit, keys, touch } = game;
    const old = game.era === "archive";
    const date = dated(game);
    return h.main
      .class(
        "console",
        model.full ? "focus" : model.opening && "launch",
        fit !== undefined && "fixed",
      )
      .onMount(
        Screen({ full: model.full, fit: fit ?? null }).pipe(
          Mount.map(() => GameMessage.LeftFullScreen()),
        ),
      )
      .children(
        h.div.class("gamebar").children(
          h.a
            .class("icon")
            .attr("href", old ? AppRoute.GameArchive.href() : AppRoute.Home.href())
            // The way back puts the cards where they were (travel.ts), not at the top.
            .attr("data-scroll", "false")
            .attr("aria-label", old ? "Back to the archive" : "Back to games")
            .children(Icon(h, "arrow-left", 20)),
          h.h1(title(game)),
          game.alpha && h.span.class("stamp").children("Alpha"),
          date && h.time.class("date").attr("datetime", date.stamp).children(date.label),
          h.div.class("tools").children(
            h.button
              .class("icon")
              .attrs({
                type: "button",
                "aria-label": model.full ? "Leave full screen" : "Full screen",
                "aria-pressed": `${model.full}`,
              })
              .on("click", GameMessage.ClickedFullScreen())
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
              allow: "autoplay; fullscreen; gamepad; unload",
              ...(fit === undefined
                ? {}
                : { width: String(fit[0]), height: String(fit[1]), scrolling: "no" }),
            }),
          ),
        h.div
          .class("keys")
          .children(
            keys === undefined
              ? game.controls.map((control) =>
                  h.span
                    .key(control)
                    .children(
                      Icon(h, control, 17),
                      ` ${control.charAt(0).toUpperCase()}${control.slice(1)}${game.controls.length === 1 && control === "keyboard" ? " required" : ""}`,
                    ),
                )
              : [...Keys(h, keys, "desktop"), ...Keys(h, touch ?? [], "mobile")],
          ),
        old && game.published !== null && Note(h, game),
        // The dark behind a game that fills the window. It is a box of its own, and the last
        // one, so that it can leave the page without disturbing the game (see styles.css).
        model.full && h.div.class("dark"),
      );
  },
});
