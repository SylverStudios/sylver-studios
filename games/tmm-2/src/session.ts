import {
  advance,
  click,
  createGame,
  fire,
  hire,
  isAsleep,
  raise,
  restart,
  rouse,
} from "./economy/economy.ts";
import type { GameState } from "./economy/economy.ts";
import { catchUp, deserialize, pack, serialize, unpack } from "./economy/save.ts";
import { asPlaytest, isPlaytest } from "./playtest/playtest.ts";
import { forget, keep, recall } from "./store.ts";

const KEYS = {
  save: "tmm2.game",
  // His own game, for as long as he is trying another.
  own: "tmm2.game.own",
  // Where a save goes when this version cannot read it, rather than being written over.
  unreadable: "tmm2.game.unreadable",
  // Which tab the save belongs to: the one that opened last.
  tab: "tmm2.game.tab",
};
const AUTOSAVE_MS = 5000;
/** A gap this long between ticks means the tab slept, so nobody leaves in it. */
const ASLEEP_MS = 2000;

/** Holds the running game: turns wall-clock time into income and keeps the save fresh. */
export class Session {
  state: GameState = createGame();
  /** Whether this run has begun. Not true once he has started over. */
  returning = false;
  /** The browser would not take the last save. */
  unsaved = false;
  /** Another tab has opened the game since. This one must leave the save alone. */
  displaced = false;
  /** The last tick made up for a gap, so whatever was on the screen before it is long over. */
  slept = false;
  private readonly tab = crypto.getRandomValues(new Uint32Array(4)).join("-");
  private opened = false;
  private lastTick = Date.now();
  private lastSave = Date.now();

  /**
   * Reads the save the first time. After that the game in memory is the newer one, even when the
   * browser refuses to save it.
   */
  load(): void {
    if (!this.opened) {
      this.opened = true;
      keep(KEYS.tab, this.tab);
      const raw = recall(KEYS.save);
      if (raw && !this.resume(raw)) {
        keep(KEYS.unreadable, raw);
      }
      if (!PLAYTEST) {
        this.goBack();
      }
    }
    this.returning = this.state.lifetimeEarned > 0;
  }

  /** Carries on from a save. False, and nothing changes, if it cannot be played. */
  private resume(raw: string): boolean {
    try {
      const saved = deserialize(raw);
      if (!saved) {
        return false;
      }
      const now = Date.now();
      this.state = catchUp(saved.state, saved.savedAt, now);
      this.lastTick = now;
      return true;
    } catch (error) {
      console.error("Could not play this save", error);
      return false;
    }
  }

  /** Whether another tab has taken over. Looked at before every save, and when that tab says so. */
  checkTab(): void {
    const owner = recall(KEYS.tab);
    this.displaced = owner !== null && owner !== this.tab;
  }

  /** While nobody is `watching`, nobody leaves. He does not doze off behind the curtain, but he does when the tab sleeps. */
  tick({ watching, dozes }: { watching: boolean; dozes: boolean }): void {
    const now = Date.now();
    const since = this.lastTick;
    this.lastTick = now;
    this.slept = now - since >= ASLEEP_MS;
    this.state = this.slept
      ? catchUp(this.state, since, now)
      : advance(this.state, (now - since) / 1000, { watching, dozes });
    if (now - this.lastSave > AUTOSAVE_MS) {
      this.save();
    }
  }

  save(): void {
    this.checkTab();
    if (this.displaced) {
      return;
    }
    this.lastSave = Date.now();
    this.unsaved = !keep(KEYS.save, serialize(this.state, this.lastTick));
  }

  export(): string {
    return pack(serialize(this.state, Date.now()));
  }

  /** Swaps this game for an exported one. False if it is not one. */
  import(code: string): boolean {
    const raw = unpack(code);
    const before = this.state;
    if (!raw || !this.resume(raw)) {
      return false;
    }
    if (isPlaytest(before)) {
      // His own game is still waiting, so this one cannot take its place.
      this.state = asPlaytest(this.state);
    } else if (isPlaytest(this.state)) {
      this.putAside(before);
    }
    keep(KEYS.tab, this.tab);
    this.save();
    return true;
  }

  private putAside(own: GameState): boolean {
    return keep(KEYS.own, serialize(own, Date.now()));
  }

  /**
   * Goes on from another state, with his own game put aside as it is. False, and nothing changes, if the
   * browser would not keep that or another tab has the game.
   */
  tryOut(state: GameState): boolean {
    this.checkTab();
    if (this.displaced || (!isPlaytest(this.state) && !this.putAside(this.state))) {
      return false;
    }
    return this.swap(serialize(asPlaytest(state), Date.now()));
  }

  /** His own game, while it is put aside. */
  get own(): GameState | null {
    return deserialize(recall(KEYS.own))?.state ?? null;
  }

  /** Goes on with his own game exactly where he left it. It earned nothing in the meantime. */
  goBack(): boolean {
    const { own } = this;
    if (!own || !this.swap(serialize(own, Date.now()))) {
      return false;
    }
    if (!this.unsaved) {
      forget(KEYS.own);
    }
    return true;
  }

  private swap(raw: string): boolean {
    if (!this.resume(raw)) {
      return false;
    }
    this.save();
    return true;
  }

  /** The player does something, which keeps him awake. False when it bounced, as everything does once he is asleep. */
  act(change: (state: GameState) => GameState | null): boolean {
    const next = isAsleep(this.state) ? null : change(this.state);
    return this.note(() => next && rouse(next));
  }

  /** The player opens something to read. It keeps him awake, but wakes nobody, and can be done while he sleeps. */
  reads(change: (state: GameState) => GameState): boolean {
    return this.note((state) => (isAsleep(state) ? change(state) : rouse(change(state))));
  }

  /** Writes down something that the player did not do. It keeps nobody awake. */
  note(change: (state: GameState) => GameState | null): boolean {
    const next = change(this.state);
    if (!next) {
      return false;
    }
    this.state = next;
    this.save();
    return true;
  }

  restart(): void {
    this.note(restart);
  }

  click(): void {
    this.state = click(this.state);
  }

  hire(id: string): boolean {
    return this.act((state) => hire(state, id));
  }

  raise(id: string): boolean {
    return this.act((state) => raise(state, id));
  }

  fire(id: string): boolean {
    return this.act((state) => fire(state, id));
  }
}
