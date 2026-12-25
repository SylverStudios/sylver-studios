import { haptic, services } from "../services.ts";

let label: HTMLLabelElement | null = null;

export function iosTickSupported(): boolean {
  if (typeof navigator === "undefined" || typeof document === "undefined") {
    return false;
  }
  if (typeof navigator.vibrate === "function") {
    return false;
  }
  const ua = navigator.userAgent;
  return /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
}

function iosSwitch(): HTMLLabelElement {
  if (label) {
    return label;
  }
  const l = document.createElement("label");
  l.setAttribute("aria-hidden", "true");
  l.style.display = "none";
  const input = document.createElement("input");
  input.type = "checkbox";
  input.setAttribute("switch", "");
  l.append(input);
  document.head.append(l);
  label = l;
  return l;
}

export function pressTick(): "ios" | "vibrate" | "off" {
  if (!services.save.data.settings.haptics) {
    return "off";
  }
  if (iosTickSupported()) {
    try {
      iosSwitch().click();
      return "ios";
    } catch {
      return "off";
    }
  }
  if (!services.hapticsSupported) {
    return "off";
  }
  haptic(14);
  return "vibrate";
}
