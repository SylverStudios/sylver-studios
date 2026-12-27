import type { Html } from "effect/ui/html";
import type { Control, Game } from "../domain/game.ts";
import { blurb, dated, page, shelf, title } from "../domain/games.ts";
import { slot } from "../liquid/face.ts";
import { Icon } from "./Icon.ts";

const named: Record<Control, string> = { keyboard: "Keyboard", mouse: "Mouse", touch: "Touch" };

/** "keyboard, mouse and touch" */
const listed = (controls: ReadonlyArray<Control>) =>
  controls
    .map((control, i) => (i === 0 ? "" : i === controls.length - 1 ? " and " : ", ") + control)
    .join("");

/**
 * One game as a card, which is also the link to its page. The liquid draws the foil card over the
 * link. The markup inside is the plain card shown until it has, and wherever it cannot run. The
 * input icons sit where the liquid draws them, so each can say what it is.
 */
const Card = <M>(
  h: Html.H<M>,
  game: Game,
  options: {
    /** How many half turns the card has been flipped. */
    readonly turns: number;
    readonly onTurn: (by: number) => M;
  },
) => {
  const { sky = "sunburst", picture } = game.card;
  const date = dated(game);
  const text = blurb(game);
  return h.a
    .key(game.slug)
    .id(slot(game.slug))
    .class("slot")
    .attrs({
      href: page(game),
      draggable: "false",
      "data-face": options.turns % 2 === 0 ? "front" : "back",
      "aria-label": [
        `${game.title}.`,
        game.alpha && "Alpha.",
        date && `${date.label}.`,
        `Plays with ${listed(game.controls)}.`,
        text.replace(/\n/g, " "),
      ]
        .filter(Boolean)
        .join(" "),
    })
    .on(
      "keydown",
      ({ key }) =>
        key === "ArrowLeft"
          ? options.onTurn(-1)
          : key === "ArrowRight"
            ? options.onTurn(1)
            : undefined,
      { preventDefault: true },
    )
    .children(
      h.span
        .class("plain", game.era, sky)
        .children(
          h.span
            .class("plain-art")
            .children(
              picture !== undefined &&
                h.img.attrs({ src: picture, alt: "", decoding: "async", draggable: "false" }),
            ),
          h.strong.style({ "--n": String(game.title.length) }).children(title(game)),
          h.span.class("plain-blurb").children(text),
          h.span.class("plain-rule"),
          game.alpha && h.span.class("plain-stamp").children("Alpha"),
          date && h.span.class("plain-date").children(date.label),
        ),
      h.span.class("modes", game.alpha && "after-stamp").children(
        game.controls.map((control) =>
          h.span
            .key(control)
            .class("mode")
            .attrs({ role: "img", "aria-label": named[control], "data-tip": named[control] })
            .children(Icon(h, control, 24)),
        ),
      ),
    );
};

/** Every game's card, newest first: the newest in a row of their own, large, and the rest under them. */
export const Shelf = <M>(
  h: Html.H<M>,
  options: {
    readonly turns: Readonly<Record<string, number>>;
    readonly onTurn: (slug: string, by: number) => M;
  },
) =>
  h.main
    .class("shelf")
    .attr("aria-label", "Games")
    .children(
      (["modern", "classic"] as const).map((era) =>
        h.div
          .key(era)
          .class("row", era === "classic" && "old")
          .children(
            shelf(era).map((game) =>
              Card(h, game, {
                turns: options.turns[game.slug] ?? 0,
                onTurn: (by) => options.onTurn(game.slug, by),
              }),
            ),
          ),
      ),
    );
