import { createApp } from "./app.ts";

declare global {
  interface Window {
    playtest?: Awaited<ReturnType<typeof createApp>>;
  }
}

try {
  window.playtest = await createApp(document.querySelector<HTMLCanvasElement>("#game")!);
} catch (error) {
  console.error(error);
  const note = document.createElement("p");
  note.id = "failed";
  note.textContent = "Downbeat Live needs WebGL, which this browser or viewer has turned off.";
  document.body.append(note);
}
