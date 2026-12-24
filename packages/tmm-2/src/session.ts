import type { PropertyId } from "./economy/balance.ts";
import {
  advance,
  buyProperty,
  click,
  closeEra,
  createGame,
  fire,
  hire,
  restart,
  upgradeMint,
  upgradeProperty,
} from "./economy/economy.ts";
import type { GameState } from "./economy/economy.ts";
import { catchUp, deserialize, pack, serialize, unpack } from "./economy/save.ts";
import type { OfflineReport } from "./economy/save.ts";
import { keep, recall } from "./store.ts";

const AUTOSAVE_MS = 5000;
/** A gap this long between ticks means the tab slept, so nobody turns or flips in it. */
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
  private readonly keys: Readonly<Record<"save" | "unreadable" | "tab", string>>;
  private readonly tab = crypto.getRandomValues(new Uint32Array(4)).join("-");
  private opened = false;
  private away: OfflineReport | null = null;
  private lastTick = Date.now();
  private lastSave = Date.now();

  /** Two games in one browser need two names, or they would write over each other. */
  constructor(name = "tmm2") {
    this.keys = {
      save: `${name}.save`,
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

  /** While nobody is watching, nobody turns or flips. */
  tick(watching: boolean): OfflineReport | null {
    const now = Date.now();
    const since = this.lastTick;
    this.lastTick = now;
    if (now - since > AWAY_MS) {
      const report = catchUp(this.state, since, now);
      this.state = report.state;
      this.save();
      return report;
    }
    this.state =
      watching && now - since < ASLEEP_MS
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
    if (!raw || !this.resume(raw)) {
      return false;
    }
    keep(this.keys.tab, this.tab);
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

  closeEra(): boolean {
    return this.act(closeEra);
  }

  click(): void {
    this.state = click(this.state);
  }

  hire(id: string, seat: number): boolean {
    return this.commit(hire(this.state, id, seat));
  }

  fire(id: string): boolean {
    return this.commit(fire(this.state, id));
  }

  upgradeMint(): boolean {
    return this.commit(upgradeMint(this.state));
  }

  buyProperty(id: PropertyId): boolean {
    return this.commit(buyProperty(this.state, id));
  }

  upgradeProperty(id: PropertyId): boolean {
    return this.commit(upgradeProperty(this.state, id));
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
