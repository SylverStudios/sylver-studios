import type { GameState } from "../economy/economy.ts";
import { openMechanics } from "../economy/mechanics.ts";
import type { Layout } from "../layout.ts";
import type { MakeView, MechanicView, Stage } from "./stage.ts";

const modules = import.meta.glob<{ default: MakeView }>("../mechanics/*/view.ts", { eager: true });

/** Puts each mechanic on screen when its era comes, and keeps it running from then on. */
export class Views {
  private readonly stage: Stage;
  private readonly shown = new Map<string, MechanicView>();
  private layout: Layout | null = null;
  /** What the views were last shown. Clicks and keys change the game between frames. */
  private before: GameState;

  /** For a mechanic that lives somewhere else, by its id. */
  private readonly others: Readonly<Record<string, MakeView>>;

  constructor(stage: Stage, others: Readonly<Record<string, MakeView>> = {}) {
    this.stage = stage;
    this.others = others;
    this.before = stage.state;
  }

  /** Opens anything the current era has brought. */
  open(): void {
    for (const { slot } of openMechanics(this.stage.state)) {
      const make = this.others[slot.id] ?? modules[`../mechanics/${slot.id}/view.ts`]?.default;
      if (!make || this.shown.has(slot.id)) {
        continue;
      }
      const view = make(this.stage);
      this.shown.set(slot.id, view);
      view.dress?.(this.stage.look);
      if (this.layout) {
        view.place?.(this.layout);
      }
    }
  }

  place(layout: Layout): void {
    this.layout = layout;
    for (const view of this.shown.values()) {
      view.place?.(layout);
    }
  }

  dress(): void {
    for (const view of this.shown.values()) {
      view.dress?.(this.stage.look);
    }
  }

  update(deltaMs: number): void {
    const { before } = this;
    this.before = this.stage.state;
    this.open();
    for (const view of this.shown.values()) {
      view.update?.(deltaMs, before);
    }
  }

  /** Whether any of them is covering the game. */
  get covering(): boolean {
    return [...this.shown.values()].some((view) => view.covers?.() ?? false);
  }

  /** What the first of them with something to say has to say about a new run. */
  greeting(): string | null {
    return [...this.shown.values()].reduce<string | null>(
      (said, view) => said ?? view.greeting?.() ?? null,
      null,
    );
  }

  firstKey(key: string, repeat: boolean): boolean {
    return [...this.shown.values()].some((view) => view.firstKey?.(key, repeat) ?? false);
  }

  key(key: string, repeat: boolean): boolean {
    return [...this.shown.values()].some((view) => view.key?.(key, repeat) ?? false);
  }
}
