export function installTouch({
  $,
  KITS,
  frame,
  picked,
  press,
  renderScore,
  scene,
  silence,
  sound,
  voice,
  state,
  restart,
  nextGeneration,
  resumeClock,
}) {
  const touchMain = document.querySelector("main");
  const deck = document.querySelector(".action-deck");
  const finish = $("finish");
  const touchPause = document.createElement("button");
  const touchDialog = document.createElement("section");
  const rotate = matchMedia("(orientation: landscape)");
  const lastTouch = new Map();
  let resuming = false;

  document.documentElement.classList.add("touch-build");
  touchPause.id = "touch-pause";
  touchPause.type = "button";
  touchPause.hidden = true;
  touchPause.textContent = "Pause";
  document.querySelector(".mast-actions").prepend(touchPause);
  $("back").textContent = "Setup";
  deck.id = "thumb-deck";
  touchMain.append(deck, finish, touchDialog);
  finish.setAttribute("role", "dialog");
  finish.setAttribute("aria-labelledby", "result");
  finish.setAttribute("aria-modal", "true");
  const finishSetup = document.createElement("button");
  finishSetup.type = "button";
  finishSetup.textContent = "Setup";
  finish.append(finishSetup);

  touchDialog.id = "touch-dialog";
  touchDialog.className = "finish";
  touchDialog.hidden = true;
  touchDialog.setAttribute("role", "dialog");
  touchDialog.setAttribute("aria-modal", "true");
  touchDialog.setAttribute("aria-labelledby", "touch-title");
  touchDialog.innerHTML = `<div class="mono overline">DOWNBEAT</div><h2 id="touch-title">Paused.</h2>
  <p>Two ticks bring you back in.</p>
  <div class="touch-dialog-actions"><button id="touch-resume" class="primary" type="button">Resume</button>
  <button id="touch-retry" type="button">Restart</button><button id="touch-setup" type="button">Setup</button></div>`;

  function syncTouchLayout() {
    const inGame = Boolean(state().run);
    document.documentElement.classList.toggle("thumb-playing", inGame);
    touchPause.hidden = !inGame || !finish.hidden;
    if (!inGame || !finish.hidden) {
      touchDialog.hidden = true;
    }
    const modal = !touchDialog.hidden || !finish.hidden;
    for (const node of [document.querySelector(".mast"), $("field"), $("sheet"), deck]) {
      node.inert = modal;
    }
  }

  function showTouchPause() {
    const { run, paused, live } = state();
    if (!run || run.view().phase !== "playing" || (!live && paused === null)) {
      return;
    }
    silence();
    resuming = false;
    touchDialog.hidden = false;
    const view = run.view();
    renderScore(run, view, view.t);
    scene(view, view.t);
    syncTouchLayout();
    $("touch-resume").focus({ preventScroll: true });
  }

  async function resumeTouch() {
    const { run, paused } = state();
    if (!run || paused === null || resuming) {
      return;
    }
    resuming = true;
    const generation = nextGeneration();
    await sound.unlock();
    resuming = false;
    if (generation !== state().token || document.hidden) {
      return;
    }
    const view = run.view();
    sound.start(view.meter, paused, true);
    resumeClock(Math.max(0, Math.ceil((paused * 2) / view.meter.beat - 1e-7)));
    for (const bar of view.bars.slice(view.index, view.index + 2)) {
      for (const note of bar.notes.filter((entry) => entry.status === "locked")) {
        voice(note.input);
      }
    }
    touchDialog.hidden = true;
    syncTouchLayout();
    touchPause.focus({ preventScroll: true });
    requestAnimationFrame((time) => frame(time, generation));
  }

  function leaveTouch() {
    touchDialog.hidden = true;
    picked();
    syncTouchLayout();
    $("start").focus({ preventScroll: true });
  }

  function touchHandLabels() {
    const { kit } = state();
    for (const button of $("hands").children) {
      const key = button.dataset.key;
      const [, name, timbre] = KITS[kit].hands[key];
      const side = key === "q" ? "Left" : "Right";
      button.dataset.side = `${side} pad`;
      button.setAttribute("aria-label", `${side} pad, ${key.toUpperCase()}: ${name}, ${timbre}`);
    }
  }

  touchPause.onclick = showTouchPause;
  $("touch-resume").onclick = resumeTouch;
  $("touch-setup").onclick = leaveTouch;
  finishSetup.onclick = leaveTouch;
  $("touch-retry").onclick = () => {
    touchDialog.hidden = true;
    syncTouchLayout();
    void restart();
  };

  deck.addEventListener("contextmenu", (event) => event.preventDefault());
  deck.addEventListener("pointerdown", (event) => {
    const pad = event.target.closest("button[data-key]");
    if (!pad || event.button !== 0 || !state().run) {
      return;
    }
    event.preventDefault();
    const key = pad.dataset.key;
    lastTouch.set(key, performance.now());
    if (pad.getAttribute("aria-disabled") !== "true") {
      press(key);
    }
  });
  deck.addEventListener("click", (event) => {
    const pad = event.target.closest("button[data-key]");
    if (
      pad &&
      event.detail === 0 &&
      pad.getAttribute("aria-disabled") !== "true" &&
      performance.now() - (lastTouch.get(pad.dataset.key) ?? -Infinity) > 450
    ) {
      press(pad.dataset.key);
    }
  });

  const blockGesture = (event) => {
    if (state().run && event.cancelable) {
      event.preventDefault();
    }
  };
  document.addEventListener("touchmove", blockGesture, { passive: false });
  document.addEventListener("gesturestart", blockGesture, { passive: false });
  document.addEventListener(
    "visibilitychange",
    (event) => {
      const { paused, run } = state();
      if (!run) {
        return;
      }
      event.stopImmediatePropagation();
      if (document.hidden || paused !== null) {
        showTouchPause();
      }
    },
    { capture: true },
  );
  rotate.addEventListener("change", showTouchPause);
  const touchState = new MutationObserver(syncTouchLayout);
  touchState.observe($("field"), { attributes: true, attributeFilter: ["class"] });
  touchState.observe(finish, { attributes: true, attributeFilter: ["hidden"] });
  new MutationObserver(touchHandLabels).observe($("hands"), { childList: true });
  touchHandLabels();
  syncTouchLayout();
}
