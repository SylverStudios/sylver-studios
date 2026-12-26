/** A published game: what its game.json says, and the address _data/games.json serves its build from. */
export interface Game {
  readonly slug: string;
  readonly title: string;
  readonly description: string;
  /** The release date as YYYY-MM-DD, or null while it has none. */
  readonly published: string | null;
  readonly alpha: boolean;
  readonly era: "modern" | "archive";
  readonly controls: ReadonlyArray<Control>;
  /** Where the game's own build is served, such as /play/tmm-2/. */
  readonly address: string;
  /**
   * The picture the game made for link previews, when its build has a share.png. The site serves a
   * copy at /games/<slug>/share.png, the address the games name in their own pages.
   */
  readonly share?: { readonly src: string; readonly width: number; readonly height: number };
}

export type Control = "keyboard" | "mouse" | "touch";
