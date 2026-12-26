// What the build's own plugins provide (see build/catalog.ts and build/content.ts).

declare module "virtual:catalog" {
  /** The published games, newest first. */
  export const games: ReadonlyArray<import("./domain/game.ts").Game>;
}

declare module "virtual:posts" {
  /** Every article, newest first. */
  export const posts: ReadonlyArray<import("./domain/article.ts").Post>;
}
