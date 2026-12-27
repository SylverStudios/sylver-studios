import { Schema } from "effect";

/** Everything the liquid needs to draw one game's card. */
export const Face = Schema.Struct({
  slug: Schema.String,
  title: Schema.String,
  /** The date as the card shows it, or "" for a game with none. */
  date: Schema.String,
  blurb: Schema.String,
  /** A classic game: a screenshot in a plain frame, where a modern game has a figure over a sky. */
  classic: Schema.Boolean,
  /** Carries the Alpha stamp. */
  stamped: Schema.Boolean,
  controls: Schema.Array(Schema.String),
  /**
   * The symbol on the back, a picture whose shape is drawn in the card's own color, and the line
   * under the title there. A game with no symbol shows its initial.
   */
  glyph: Schema.optionalKey(Schema.String),
  hint: Schema.String,
  sky: Schema.Literals(["sunburst", "deep"]),
  /** How big the figure is drawn in the card's window, how far it sits below the middle, and how much it slides. */
  frame: Schema.Tuple([Schema.Number, Schema.Number, Schema.Number, Schema.Number]),
  figure: Schema.optionalKey(Schema.String),
  token: Schema.optionalKey(Schema.String),
  scatter: Schema.optionalKey(Schema.String),
  shot: Schema.optionalKey(Schema.String),
});
export type Face = typeof Face.Type;

/** The id of the link that holds a card's place in the page. The liquid draws the card over it. */
export const slot = (slug: string) => `card-${slug}`;
