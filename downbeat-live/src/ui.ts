import { face, icon, isIcon, text } from "./art.ts";
import type { Choice, Screen, Summary } from "./app.ts";
import type { Layout } from "./contract.ts";
import { TEMPOS } from "./data/rules.ts";

interface Actions {
  choice(): Choice;
  choose(change: Partial<Choice>): void;
  play(practice: boolean): Promise<void>;
  resume(): Promise<void>;
  again(): Promise<void>;
  home(): void;
  muted(): boolean;
  mute(): void;
  offset(): number;
  setOffset(ms: number): void;
  calibrate(): Promise<void>;
  audition(key: "q" | "w"): Promise<void>;
  tap(at: number): void;
}

const $ = (selector: string) => document.querySelector<HTMLElement>(selector)!;
const $$ = (selector: string) => document.querySelectorAll<HTMLElement>(selector);
const BONE = "#f7efd8";
/** Timing errors smaller than this are not worth correcting. */
const STEADY_MS = 12;

function picture(node: HTMLElement, source: HTMLCanvasElement, label = "") {
  const image = document.createElement("img");
  image.src = source.toDataURL();
  image.alt = label;
  image.draggable = false;
  image.style.setProperty("--w", String(source.width));
  image.style.setProperty("--h", String(source.height));
  node.replaceChildren(image);
}

const signed = (ms: number) => `${ms > 0 ? "+" : ""}${ms} MS`;

const on = (selector: string, act: (node: HTMLElement) => void) => {
  for (const node of $$(selector)) {
    node.addEventListener("click", () => act(node));
  }
};

function dots(count: number) {
  for (const [i, node] of $$("#taps i").entries()) {
    node.className = i < count ? "on" : "";
  }
}

export function createMenus(actions: Actions) {
  for (const node of $$("[data-icon]")) {
    const name = node.dataset.icon ?? "";
    if (isIcon(name)) {
      picture(node, icon(name));
    }
  }
  for (const node of $$("[data-text]")) {
    const content = node.dataset.text ?? "";
    picture(node, text(content, node.dataset.color ?? BONE), content);
  }

  function refresh() {
    const { kit, boss, tempo } = actions.choice();
    for (const node of $$("[data-kit]")) {
      node.setAttribute("aria-pressed", String(node.dataset.kit === kit));
    }
    for (const node of $$("[data-boss]")) {
      node.setAttribute("aria-pressed", String(node.dataset.boss === boss));
    }
    for (const node of $$("[data-tempo]")) {
      node.setAttribute("aria-pressed", String(node.dataset.tempo === String(tempo)));
    }
    for (const node of $$(".mute")) {
      const muted = actions.muted();
      picture(node, icon(muted ? "mute" : "sound"));
      node.setAttribute("aria-label", muted ? "Turn sound on" : "Turn sound off");
      node.setAttribute("aria-pressed", String(!muted));
    }
  }

  function showOffset(ms: number) {
    picture($("#offset"), text(signed(ms), "#ffe680"), `Offset ${ms} milliseconds`);
  }

  for (const kit of ["shield", "mace"] as const) {
    on(`[data-kit="${kit}"]`, () => {
      actions.choose({ kit });
      refresh();
      void actions.audition("q");
    });
  }
  for (const boss of ["gate", "moth"] as const) {
    picture($(`[data-face="${boss}"]`), face(boss));
    on(`[data-boss="${boss}"]`, () => {
      actions.choose({ boss });
      refresh();
    });
  }
  for (const tempo of TEMPOS) {
    on(`[data-tempo="${tempo}"]`, () => {
      actions.choose({ tempo });
      refresh();
    });
  }
  on("#fight", () => void actions.play(false));
  on("#practice", () => void actions.play(true));
  on("#resume", () => void actions.resume());
  on(".again", () => void actions.again());
  on(".home", () => actions.home());
  on(".mute", () => {
    actions.mute();
    refresh();
  });
  on(".timing", () => {
    dots(0);
    $("#calibrate").dataset.done = "false";
    void actions.calibrate();
  });
  on("[data-nudge]", (node) => {
    actions.setOffset(actions.offset() + Number(node.dataset.nudge));
    showOffset(actions.offset());
  });
  $("#calibrate").addEventListener("pointerdown", (event) => {
    if (event.button === 0) {
      event.preventDefault();
      actions.tap(event.timeStamp || performance.now());
    }
  });
  for (const node of $$("#calibrate button")) {
    node.addEventListener("pointerdown", (event) => event.stopPropagation());
  }
  on("#fix", (node) => {
    actions.setOffset(actions.offset() + Number(node.dataset.drift));
    node.hidden = true;
  });

  return {
    layout({ orientation, scale }: Layout) {
      const { style, dataset } = document.documentElement;
      dataset.shape = orientation;
      style.setProperty("--px", `${scale / (devicePixelRatio || 1)}px`);
    },
    show(screen: Screen) {
      document.documentElement.dataset.screen = screen;
      for (const node of $$("section[data-screen]")) {
        node.hidden = node.dataset.screen !== screen;
      }
      refresh();
      $(`section[data-screen="${screen}"] .first`)?.focus({ preventScroll: true });
    },
    result({ won, hits, misses, drift }: Summary) {
      picture($("#verdict"), text(won ? "BOSS DOWN" : "THEY FELL", won ? "#ffe680" : "#ff8561"));
      $("#verdict").firstElementChild?.setAttribute("alt", won ? "Boss down" : "The party fell");
      picture($("#hits"), text(String(hits), "#9ff5da"), `${hits} notes hit`);
      picture($("#misses"), text(String(misses), "#ff8561"), `${misses} notes missed`);
      const off = drift !== null && Math.abs(drift) >= STEADY_MS;
      $("#drift").hidden = drift === null;
      $("#fix").hidden = !off;
      if (drift !== null) {
        const side = off ? (drift > 0 ? "LATE" : "EARLY") : "STEADY";
        picture($("#drift-text"), text(off ? `${Math.abs(drift)} MS ${side}` : side, BONE), side);
        $("#needle").style.setProperty("--at", String(Math.max(-1, Math.min(1, drift / 120))));
        $("#fix").dataset.drift = String(drift);
      }
    },
    tapped: dots,
    calibrated(ms: number) {
      dots(8);
      showOffset(ms);
      $("#calibrate").dataset.done = "true";
      $("#calibrate .home").focus({ preventScroll: true });
    },
  };
}
