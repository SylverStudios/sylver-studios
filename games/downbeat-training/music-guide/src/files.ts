/** The composer's own files: picked from the device, checked against the loop and switched in. */
import type { Conductor } from "./conductor.ts";
import { $, make } from "./dom.ts";
import { judge } from "./loops.ts";
import { LAYERS } from "./picture.ts";

export function createFiles(conductor: Conductor) {
  /** Why a layer's file could not be read. */
  const failed: Array<string> = ["", "", "", ""];

  function describe() {
    for (const [layer, file] of conductor.files.entries()) {
      const node = $(`.file[data-layer="${layer}"]`);
      const line = node.querySelector<HTMLElement>(".verdict")!;
      const verdict = file && judge(file.buffer.duration, conductor.settings.bpm);
      line.textContent = verdict
        ? `${file.name}: ${verdict.text}`
        : failed[layer] || "No file yet.";
      line.classList.toggle("fits", verdict?.fits === true);
      line.classList.toggle("off", verdict?.fits === false || Boolean(failed[layer]));
      node.querySelector<HTMLElement>(".check")!.hidden = !file;
      node.querySelector<HTMLElement>(".remove")!.hidden = !file;
    }
  }

  $("#files").replaceChildren(
    ...LAYERS.toReversed().map(({ name, colour, layer }) => {
      const node = make("div", { className: "file" });
      node.dataset.layer = String(layer);
      node.style.setProperty("--colour", colour);
      const input = make("input", { type: "file", accept: "audio/*,.wav,.aif,.aiff,.flac" });
      input.setAttribute("aria-label", `Choose a ${name.toLowerCase()} file`);
      const pick = make("label", { className: "button", textContent: "Choose a file" });
      pick.append(input);
      const use = make("input", { type: "checkbox" });
      const check = make("label", { className: "check" });
      check.append(use, make("span", { textContent: "Use it" }));
      const remove = make("button", { type: "button", className: "remove", textContent: "Remove" });
      const row = make("div", { className: "row" });
      row.append(make("strong", { textContent: name }), pick, check, remove);
      node.append(row, make("p", { className: "verdict" }));

      let latest = 0;
      async function load(picked: File) {
        const mine = ++latest;
        try {
          const buffer = await conductor.decode(await picked.arrayBuffer());
          if (mine !== latest) {
            return;
          }
          conductor.files[layer] = { name: picked.name, buffer, use: true };
          use.checked = true;
          failed[layer] = "";
        } catch {
          conductor.files[layer] = null;
          failed[layer] = `${picked.name}: this browser cannot read it. Try a WAV.`;
        }
        describe();
      }
      input.addEventListener("change", () => {
        const picked = input.files?.[0];
        if (picked) {
          void load(picked);
          input.value = "";
        }
      });
      use.addEventListener("change", () => {
        const file = conductor.files[layer];
        if (file) {
          conductor.files[layer] = { ...file, use: use.checked };
        }
      });
      remove.addEventListener("click", () => {
        latest++;
        conductor.files[layer] = null;
        failed[layer] = "";
        describe();
      });
      return node;
    }),
  );
  const volume = $<HTMLInputElement>("#volume");
  volume.addEventListener("input", () => conductor.setVolume(Number(volume.value)));
  describe();
  return { describe };
}
