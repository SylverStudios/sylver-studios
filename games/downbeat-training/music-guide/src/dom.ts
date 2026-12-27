export const $ = <T extends HTMLElement = HTMLElement>(selector: string) =>
  document.querySelector<T>(selector)!;
export const $$ = <T extends HTMLElement = HTMLElement>(selector: string) =>
  document.querySelectorAll<T>(selector);

interface Props {
  type?: string;
  className?: string;
  textContent?: string;
  accept?: string;
  src?: string;
  alt?: string;
  id?: string;
}

export function make<K extends keyof HTMLElementTagNameMap>(tag: K, props: Props = {}) {
  const node = document.createElement(tag);
  Object.assign(node, props);
  return node;
}

/** Writes text only when it changes, so that a screen reader is not told twice. */
export function say(node: Element, text: string) {
  if (node.textContent !== text) {
    node.textContent = text;
  }
}
