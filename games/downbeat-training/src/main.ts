import { createApp } from "./app.ts";

declare global {
  interface Window {
    training?: Awaited<ReturnType<typeof createApp>>;
  }
}

try {
  window.training = await createApp(document.querySelector<HTMLCanvasElement>("#game")!);
} catch (error) {
  console.error(error);
  const note = document.createElement("p");
  note.id = "failed";
  note.textContent = "Downbeat Training needs a newer browser.";
  document.body.append(note);
}
