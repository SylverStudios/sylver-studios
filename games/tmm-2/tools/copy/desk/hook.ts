// Runs in the preview before any of the game does: at a size and with a memory of its own, and with
// whatever has been edited in place of what the game says.

/** What he has written, by the name of the piece. */
export type Edits = Readonly<Record<string, string>>;

/** What the game puts in place of each {name}. */
interface Fills {
  readonly [name: string]: string | number | boolean | null | undefined;
}

interface Hook {
  edits: Edits;
  /** How long the game leaves things up, in milliseconds. */
  stays: Record<string, number>;
  /** Everything the code has said since this was last emptied. */
  said: Set<string>;
  /** What was said while the game loaded, and is not said again. An edit of it needs the preview to load again. */
  atLoad: ReadonlySet<string>;
  say: (id: string, was: () => string, fills?: () => Fills) => string;
}

export const fill = (text: string, fills: Fills): string =>
  text.replaceAll(/\{(\w+)\}/g, (whole, name: string) =>
    name in fills ? String(fills[name]) : whole,
  );

const desk = window.parent === window ? undefined : window.parent.desk;

export const hook: Hook = {
  edits: desk?.edits() ?? {},
  stays: {},
  said: new Set(),
  atLoad: new Set(),
  say(id, was, fills) {
    hook.said.add(id);
    const now = hook.edits[id];
    return now === undefined ? was() : fills ? fill(now, fills()) : now;
  },
};
window.copy = hook;

// The game takes the keyboard as it starts and with every press, which would stop whoever is typing.
window.focus = () => {};

/** Does something each time before one of the game's own methods. */
export function before<
  N extends string,
  A extends Array<never>,
  O extends { [K in N]: (...args: A) => void },
>(owner: O, name: N, act: (self: O, ...args: A) => void): void {
  const was: (...args: A) => void = owner[name];
  Object.assign(owner, {
    [name](this: O, ...args: A): void {
      act(this, ...args);
      was.apply(this, args);
    },
  });
}

/** As wide as the frame, with the pixels and the hands of the screen that it stands for. */
const upright = window.innerHeight > window.innerWidth;
const ratio = upright ? (window.innerWidth < 360 ? 2 : 3) : 1;
Object.defineProperty(window, "devicePixelRatio", { get: () => ratio });
const matches = window.matchMedia.bind(window);
window.matchMedia = (query) => {
  const list = matches(query);
  if (query.includes("hover: none")) {
    Object.defineProperty(list, "matches", { value: upright });
  }
  return list;
};

/** Nothing here is kept, and his own game in this browser is out of reach. */
class Memory implements Storage {
  readonly #kept = new Map<string, string>();
  get length(): number {
    return this.#kept.size;
  }
  clear(): void {
    this.#kept.clear();
  }
  getItem(key: string): string | null {
    return this.#kept.get(key) ?? null;
  }
  key(index: number): string | null {
    return [...this.#kept.keys()][index] ?? null;
  }
  removeItem(key: string): void {
    this.#kept.delete(key);
  }
  setItem(key: string, value: string): void {
    this.#kept.set(key, value);
  }
}
Object.defineProperty(window, "localStorage", { value: new Memory() });
localStorage.setItem("tmm2.settings", JSON.stringify({ reducedMotion: true }));

declare global {
  interface Window {
    copy: Hook;
    desk?: { edits: () => Edits };
  }
}
