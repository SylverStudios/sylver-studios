/** What is supposedly taking so long. Ours, not his. */
const EXCUSES = [
  "Counting Father's money",
  "Adding ten floors",
  "Gilding the seat belts",
  "Measuring the crowd again",
  "Hiding the tax returns",
  "Combing it over",
  "Stiffing the loading bar",
];
const EACH = 1 / EXCUSES.length;

const page = document.querySelector<HTMLElement>("#loading");
const bar = page?.querySelector<HTMLElement>("i");
const excuse = page?.querySelector<HTMLElement>("p");

/** From 0 to 1. The bar never goes backward, whatever the loader finds on the way. */
let most = 0;
export function showProgress(share: number): void {
  most = Math.max(most, share);
  if (bar && excuse) {
    bar.style.width = `${Math.round(most * 100)}%`;
    excuse.textContent = `${EXCUSES[Math.min(EXCUSES.length - 1, Math.floor(most / EACH))]}...`;
  }
}

export function doneLoading(): void {
  page?.classList.add("done");
  page?.addEventListener("transitionend", () => page.remove(), { once: true });
}

/** What the tab says while nobody is looking at it. */
const PINING = "The money noticed you left";

/** Calls you back from another tab, and stops as soon as you are. */
export function pine(): void {
  let title = document.title;
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      title = document.title;
      document.title = PINING;
    } else if (document.title === PINING) {
      document.title = title;
    }
  });
}
