const STYLE = `
  .save-box { font: 16px/1.4 system-ui, sans-serif; color: #fff6c8; background: #3a0d16;
    border: 4px solid #e8b43a; border-radius: 0; padding: 18px; width: min(440px, 88vw);
    box-sizing: border-box; }
  .save-box::backdrop { background: rgb(18 6 10 / 0.78); }
  .save-box h2 { margin: 0 0 8px; color: #ffd54a; font-size: 20px; }
  .save-box p { margin: 0 0 10px; }
  .save-box textarea { width: 100%; height: 130px; box-sizing: border-box; resize: none;
    font: 16px/1.3 ui-monospace, monospace; background: #14090d; color: #fff6c8;
    border: 2px solid #8a5310; padding: 8px; }
  .save-box div { display: flex; gap: 8px; margin-top: 12px; }
  .save-box button { flex: 1; min-height: 44px; font: bold 15px system-ui, sans-serif;
    color: #260e14; background: #ffd54a; border: 2px solid #260e14; cursor: pointer; }
  .save-box output { display: block; min-height: 1.4em; margin-top: 8px; color: #ff9a8a; }
`;

/** Opens a box made of HTML over the game. Null while there is one already. */
export function openBox(title: string, content: string): HTMLDialogElement | null {
  if (document.querySelector(".save-box")) {
    return null;
  }
  const box = document.createElement("dialog");
  box.className = "save-box";
  box.setAttribute("aria-labelledby", "save-box-title");
  box.innerHTML = `<style>${STYLE}</style><h2 id="save-box-title">${title}</h2>${content}`;
  box.addEventListener("keydown", (event) => event.stopPropagation());
  box.addEventListener("close", () => box.remove());
  document.body.append(box);
  box.showModal();
  return box;
}

/**
 * A box for moving a save between browsers. It is made of HTML because copying, pasting and the
 * phone's keyboard need a real text field.
 */
export function openSaveBox(code: string, load: (code: string) => boolean): void {
  const box = openBox(
    "Your save",
    `
    <p>Copy this to take your fortune with you, or paste another one over it and load it. Loading replaces this game.</p>
    <textarea spellcheck="false" autocapitalize="off" autocomplete="off" aria-label="Save code"></textarea>
    <output></output>
    <div><button data-do="copy">Copy</button><button data-do="load">Load</button><button data-do="close">Close</button></div>`,
  );
  if (!box) {
    return;
  }
  const field = box.querySelector("textarea")!;
  const message = box.querySelector("output")!;
  const on = (name: string, press: () => void): void =>
    box.querySelector(`[data-do=${name}]`)!.addEventListener("click", press);
  field.value = code;
  on("close", () => box.close());
  on("load", () => {
    if (load(field.value)) {
      box.close();
    } else {
      message.textContent = "That is not a save. Very unfair.";
    }
  });
  on("copy", () => {
    field.select();
    navigator.clipboard.writeText(field.value).then(
      () => (message.textContent = "Copied."),
      () => (message.textContent = "Your browser would not let us. Copy the text by hand."),
    );
  });
}
