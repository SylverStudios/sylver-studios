import { advance, click, createGame, fire, hire, restart, upgradeMint } from "./economy/economy.ts";
import type { GameState } from "./economy/economy.ts";
import { catchUp, deserialize, pack, serialize, unpack } from "./economy/save.ts";
import type { OfflineReport } from "./economy/save.ts";
import { asPlaytest, isPlaytest } from "./playtest.ts";
import { forget, keep, recall } from "./store.ts";

const AUTOSAVE_MS = 5000;
/** A gap this long between ticks means the tab slept, so nobody leaves in it. */
const ASLEEP_MS = 2000;
/** One this long is worth reporting as time away. */
const AWAY_MS = 60_000;

/** Holds the running game: turns wall-clock time into income and keeps the save fresh. */
export class Session {
  state: GameState = createGame();
  /** Whether this run has begun. Not true of the one that follows a bankruptcy. */
  returning = false;
  /** The browser would not take the last save. */
  unsaved = false;
  /** Another tab has opened the game since. This one must leave the save alone. */
  displaced = false;
  /** The last tick made up for a gap, so whatever was on the screen before it is long over. */
  slept = false;
  private readonly keys: Readonly<Record<"save" | "own" | "unreadable" | "tab", string>>;
  private readonly tab = crypto.getRandomValues(new Uint32Array(4)).join("-");
  private opened = false;
  private away: OfflineReport | null = null;
  private lastTick = Date.now();
  private lastSave = Date.now();

  /** Two games in one browser need two names, or they would write over each other. "tmm2" was the game before this one. */
  constructor(name: string) {
    this.keys = {
      save: `${name}.save`,
      // His own game, for as long as he is trying another.
      own: `${name}.save.own`,
      // Where a save goes when this version cannot read it, rather than being written over.
      unreadable: `${name}.save.unreadable`,
      // Which tab the save belongs to: the one that opened last.
      tab: `${name}.tab`,
    };
  }

  /**
   * Reads the save the first time. After that the game in memory is the newer one, even when the
   * browser refuses to save it.
   */
  load(): OfflineReport | null {
    if (!this.opened) {
      this.opened = true;
      keep(this.keys.tab, this.tab);
      const raw = recall(this.keys.save);
      if (raw && !this.resume(raw)) {
        keep(this.keys.unreadable, raw);
      }
      if (!PLAYTEST) {
        this.goBack();
      }
    }
    const report = this.away;
    this.away = null;
    this.returning = this.state.lifetimeEarned > 0;
    return report;
  }

  /** Whether a save belongs to this game. */
  protected accepts(_state: GameState): boolean {
    return true;
  }

  /** Carries on from a save. False, and nothing changes, if it cannot be played. */
  private resume(raw: string): boolean {
    try {
      const saved = deserialize(raw);
      if (!saved || !this.accepts(saved.state)) {
        return false;
      }
      const now = Date.now();
      this.away = catchUp(saved.state, saved.savedAt, now);
      this.state = this.away.state;
      this.lastTick = now;
      return true;
    } catch (error) {
      console.error("Could not play this save", error);
      return false;
    }
  }

  /** Whether another tab has taken over. Looked at before every save, and when that tab says so. */
  checkTab(): void {
    const owner = recall(this.keys.tab);
    this.displaced = owner !== null && owner !== this.tab;
  }

  /** While nobody is watching, nobody leaves. */
  tick(watching: boolean): OfflineReport | null {
    const now = Date.now();
    const since = this.lastTick;
    this.lastTick = now;
    this.slept = now - since >= ASLEEP_MS;
    if (now - since > AWAY_MS) {
      const report = catchUp(this.state, since, now);
      this.state = report.state;
      this.save();
      return report;
    }
    this.state =
      watching && !this.slept
        ? advance(this.state, (now - since) / 1000)
        : catchUp(this.state, since, now).state;
    if (now - this.lastSave > AUTOSAVE_MS) {
      this.save();
    }
    return null;
  }

  save(): void {
    this.checkTab();
    if (this.displaced) {
      return;
    }
    this.lastSave = Date.now();
    this.unsaved = !keep(this.keys.save, serialize(this.state, this.lastTick));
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
    keep(this.keys.tab, this.tab);
    this.save();
    return true;
  }

  private putAside(own: GameState): boolean {
    return keep(this.keys.own, serialize(own, Date.now()));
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
    return deserialize(recall(this.keys.own))?.state ?? null;
  }

  /** Goes on with his own game exactly where he left it. It earned nothing in the meantime. */
  goBack(): boolean {
    const { own } = this;
    if (!own || !this.swap(serialize(own, Date.now()))) {
      return false;
    }
    if (!this.unsaved) {
      forget(this.keys.own);
    }
    return true;
  }

  private swap(raw: string): boolean {
    if (!this.resume(raw)) {
      return false;
    }
    this.away = null;
    this.save();
    return true;
  }

  /** Makes a purchase or any other change. False when it bounced. */
  act(change: (state: GameState) => GameState | null): boolean {
    return this.commit(change(this.state));
  }

  restart(): void {
    this.act(restart);
  }

  click(): void {
    this.state = click(this.state);
  }

  hire(id: string, instead?: string): boolean {
    return this.commit(hire(this.state, id, instead));
  }

  fire(id: string): boolean {
    return this.commit(fire(this.state, id));
  }

  upgradeMint(): boolean {
    return this.commit(upgradeMint(this.state));
  }

  private commit(next: GameState | null): boolean {
    if (!next) {
      return false;
    }
    this.state = next;
    this.save();
    return true;
  }
}
