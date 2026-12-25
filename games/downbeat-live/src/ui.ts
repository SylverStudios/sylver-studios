import { card, icon, isIcon, text } from "./art.ts";
import type { Choice, Mode, Screen, Summary } from "./app.ts";
import type { Key, Layout } from "./contract.ts";
import { OPENINGS } from "./data/combos.ts";
import { TEMPOS } from "./data/rules.ts";
import { remember } from "./memory.ts";
import { FACES } from "./stage/faces.js";

interface Actions {
  choice(): Choice;
  choose(change: Partial<Choice>): void;
  play(mode: Mode): Promise<void>;
  /** Has the first minute been played or skipped? */
  learned(): boolean;
  resume(): Promise<void>;
  again(): Promise<void>;
  home(): void;
  muted(): boolean;
  mute(): void;
  offset(): number;
  setOffset(ms: number): void;
  calibrate(): Promise<void>;
  audition(key: Key): Promise<void>;
  tap(at: number): void;
}

const $ = (selector: string) => document.querySelector<HTMLElement>(selector)!;
const $$ = (selector: string) => document.querySelectorAll<HTMLElement>(selector);
const BONE = "#f7efd8";
/** Timing errors smaller than this are not worth correcting. */
const STEADY_MS = 12;

interface Picture {
  src: string;
  width: number;
  height: number;
}
const FACE = { width: 44, height: 26 };

function picture(node: HTMLElement, source: HTMLCanvasElement | Picture, label = "") {
  const image = document.createElement("img");
  image.src = "src" in source ? source.src : source.toDataURL();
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

  /** The chosen weapon's combos, redrawn only when the weapon changes. */
  let listed = "";
  function list(kit: Choice["kit"]) {
    if (listed === kit) {
      return;
    }
    listed = kit;
    const rows = OPENINGS.map((id) => {
      const row = document.createElement("i");
      picture(row, card(kit, id), `${id} combo`);
      return row;
    });
    $("#combos").replaceChildren(...rows);
  }

  function refresh() {
    const { kit, boss, tempo, form } = actions.choice();
    list(kit);
    for (const node of $$("[data-kit]")) {
      node.setAttribute("aria-pressed", String(node.dataset.kit === kit));
    }
    for (const node of $$("[data-boss]")) {
      node.setAttribute("aria-pressed", String(node.dataset.boss === boss));
    }
    for (const node of $$("[data-tempo]")) {
      node.setAttribute("aria-pressed", String(node.dataset.tempo === String(tempo)));
    }
    for (const node of $$("[data-form]")) {
      node.setAttribute("aria-pressed", String(node.dataset.form === String(form)));
    }
    $("#learn").hidden = !actions.learned();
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
      void actions.audition("light");
    });
  }
  for (const boss of ["gate", "moth"] as const) {
    picture($(`[data-face="${boss}"]`), { ...FACE, src: FACES[boss] });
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
  for (const form of [24, 12] as const) {
    on(`[data-form="${form}"]`, () => {
      actions.choose({ form });
      refresh();
    });
  }
  // The first Play is the first minute. After that it is the fight.
  on("#play", () => void actions.play(actions.learned() ? "fight" : "lesson"));
  on("#learn", () => void actions.play("lesson"));
  on(".fight", () => {
    remember({ learned: true });
    void actions.play("fight");
  });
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

  let deafUntil = 0;
  let opening = 0;
  let waking = 0;
  let pressed = 0;
  document.addEventListener(
    "pointerdown",
    ({ timeStamp }) => {
      pressed = timeStamp;
    },
    { capture: true },
  );
  document.addEventListener(
    "click",
    (event) => {
      // A click from the keyboard has no press of its own.
      if ((event.detail === 0 ? event.timeStamp : pressed) < deafUntil) {
        event.preventDefault();
        event.stopPropagation();
      }
    },
    { capture: true },
  );

  return {
    layout({ orientation, scale, fight }: Layout) {
      const { style, dataset } = document.documentElement;
      dataset.shape = orientation;
      style.setProperty("--px", `${scale / (devicePixelRatio || 1)}px`);
      style.setProperty("--fight-x", String(fight.x));
    },
    mode(mode: Mode) {
      document.documentElement.dataset.mode = mode;
    },
    /** The lesson's words, for a screen reader. */
    say(words: string) {
      if ($("#say").textContent !== words) {
        $("#say").textContent = words;
      }
    },
    show(screen: Screen, beatMs: number) {
      const root = document.documentElement;
      const before = root.dataset.screen;
      root.dataset.screen = screen;
      root.style.setProperty("--beat-ms", `${beatMs}ms`);
      // A thumb still on the beat must not press what has just appeared under it. The beat is counted
      // from the frame after the one that draws the panel, however late that comes. A choice in the menu
      // shows the menu again, which is not a new panel.
      if (before !== screen) {
        const panel = before !== undefined && screen !== "play";
        cancelAnimationFrame(opening);
        clearTimeout(waking);
        root.toggleAttribute("data-deaf", panel);
        deafUntil = panel ? Infinity : 0;
        if (panel) {
          opening = requestAnimationFrame(() => {
            opening = requestAnimationFrame(() => {
              deafUntil = performance.now() + beatMs;
              waking = window.setTimeout(() => root.removeAttribute("data-deaf"), beatMs);
            });
          });
        }
      }
      for (const node of $$("section[data-screen]")) {
        node.hidden = true;
      }
      // Laid out without them, so a card that opens again starts filling from nothing.
      root.getBoundingClientRect();
      for (const node of $$(`section[data-screen="${screen}"]`)) {
        node.hidden = false;
      }
      refresh();
      $(`section[data-screen="${screen}"] .first`)?.focus({ preventScroll: true });
    },
    result({ won, stands, hits, misses, drift }: Summary) {
      $("section[data-screen=result]").dataset.won = String(won);
      const verdict = won ? "Boss down" : stands ? "Boss got away" : "They fell";
      const color = won ? "#ffe680" : stands ? BONE : "#ff8561";
      picture($("#verdict"), text(verdict.toUpperCase(), color), verdict);
      // The cause, as a picture: the crash and the combo that builds against it, or the boss running.
      const { kit } = actions.choice();
      $("#cause").hidden = won;
      $("#cause").setAttribute(
        "aria-label",
        stands
          ? "The song ran out and the boss ran off. Offence and solos hurt it most."
          : "A crash landed. Defence bars build the stacks that stop it.",
      );
      picture($("#blow"), icon(stands ? "skip" : "crash"));
      picture($("#answer"), card(kit, stands ? "offence" : "defence"));
      picture($("#hits"), text(String(hits), "#9ff5da"), `${hits} notes hit`);
      picture($("#misses"), text(String(misses), "#ff8561"), `${misses} notes missed`);
      const off = drift !== null && Math.abs(drift) >= STEADY_MS;
      $("#drift").hidden = !off;
      if (off) {
        const side = drift > 0 ? "LATE" : "EARLY";
        const words = `${Math.abs(drift)} MS ${side}`;
        picture($("#drift-text"), text(words, BONE), words);
        $("#fix").dataset.drift = String(drift);
        $("#fix").hidden = false;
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
