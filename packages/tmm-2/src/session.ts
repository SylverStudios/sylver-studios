import type { PropertyId } from "./economy/balance.ts";
import {
  advance,
  buyProperty,
  click,
  createGame,
  fire,
  hire,
  upgradeMint,
} from "./economy/economy.ts";
import type { GameState } from "./economy/economy.ts";
import { catchUp, deserialize, serialize } from "./economy/save.ts";
import type { OfflineReport } from "./economy/save.ts";

const SAVE_KEY = "tmm2.save";
const AUTOSAVE_MS = 5000;
/** A gap this long between ticks means the tab slept, so it is reported as time away. */
const AWAY_MS = 60_000;

/** Holds the running game: turns wall-clock time into income and keeps the save fresh. */
export class Session {
  state: GameState = createGame();
  returning = false;
  private lastTick = Date.now();
  private lastSave = Date.now();

  load(): OfflineReport | null {
    const saved = deserialize(localStorage.getItem(SAVE_KEY));
    this.lastTick = Date.now();
    if (!saved) {
      return null;
    }
    this.returning = true;
    const report = catchUp(saved.state, saved.savedAt, this.lastTick);
    this.state = report.state;
    return report;
  }

  tick(): OfflineReport | null {
    const now = Date.now();
    const since = this.lastTick;
    this.lastTick = now;
    if (now - since > AWAY_MS) {
      const report = catchUp(this.state, since, now);
      this.state = report.state;
      this.save();
      return report;
    }
    this.state = advance(this.state, (now - since) / 1000);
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

  click(): void {
    this.state = click(this.state);
  }

  hire(id: string): boolean {
    return this.commit(hire(this.state, id));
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

  private commit(next: GameState | null): boolean {
    if (!next) {
      return false;
    }
    this.state = next;
    this.save();
    return true;
  }
}
