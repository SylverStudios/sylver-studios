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

const SAVE_KEY = "tmm2.save";
/** Where a save goes when this version cannot read it, rather than being written over. */
const UNREADABLE_KEY = "tmm2.save.unreadable";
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
  private lastTick = Date.now();
  private lastSave = Date.now();

  load(): OfflineReport | null {
    const raw = localStorage.getItem(SAVE_KEY);
    const saved = deserialize(raw);
    this.lastTick = Date.now();
    if (!saved) {
      if (raw) {
        localStorage.setItem(UNREADABLE_KEY, raw);
      }
      return null;
    }
    const report = catchUp(saved.state, saved.savedAt, this.lastTick);
    this.returning = report.state.lifetimeEarned > 0;
    this.state = report.state;
    return report;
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
    this.lastSave = Date.now();
    try {
      localStorage.setItem(SAVE_KEY, serialize(this.state, this.lastTick));
    } catch (error) {
      console.error("Could not save the game", error);
    }
  }

  export(): string {
    return pack(serialize(this.state, Date.now()));
  }

  /** Swaps the save for an exported one, which `load` then reads. False if it is not one. */
  import(code: string): boolean {
    const raw = unpack(code);
    if (!raw) {
      return false;
    }
    localStorage.setItem(SAVE_KEY, raw);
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
