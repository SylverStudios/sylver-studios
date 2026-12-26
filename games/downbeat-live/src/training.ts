/**
 * The training room, whole, inside this page. It gets a document of its own, so neither game's keys,
 * styles or screens reach the other's.
 */
import page from "virtual:training";
import { BACK } from "../../downbeat-training/src/embed.ts";

export function createTraining(onBack: () => void) {
  let room: HTMLIFrameElement | null = null;

  function close() {
    room?.remove();
    room = null;
    window.removeEventListener("message", heard);
    onBack();
  }

  function heard({ source, data }: MessageEvent) {
    if (room && source === room.contentWindow && data === BACK) {
      close();
    }
  }

  return {
    get open() {
      return room !== null;
    },
    enter() {
      if (room) {
        return;
      }
      room = document.createElement("iframe");
      room.id = "training-room";
      room.title = "Training room";
      room.allow = "autoplay";
      room.srcdoc = page.replace('<html lang="en">', '<html lang="en" data-embedded>');
      room.addEventListener("load", () => room?.contentWindow?.focus());
      window.addEventListener("message", heard);
      document.body.append(room);
    },
  };
}
