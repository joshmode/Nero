/**
 * Hand-over between content scripts. After an extension update or reload the
 * old script keeps running in every open tab, beside the newly injected one.
 * Both see the same DOM, so the newcomer announces itself (DOM events reach
 * every isolated world, synchronously), the older one goes quiet without
 * touching the page, and the newcomer removes whatever was left behind.
 */
export const TAKEOVER_EVENT = "nero:takeover";

const ELEMENT_SELECTOR = "[data-nero], [data-nero-shadow]";

const STYLE_SELECTOR =
  "#nero-theme-styles, #nero-prepaint, style[data-nero-shadow-style], style[data-nero-ignore][id^='nero-']";

function removeRootVariables(root: HTMLElement): void {
  const names = Array.from(root.style).filter((name) => name.startsWith("--nero-"));
  for (const name of names) {
    root.style.removeProperty(name);
  }
  if (root.getAttribute("style") === "") {
    root.removeAttribute("style");
  }
}

function sweep(scope: Document | ShadowRoot): void {
  for (const element of scope.querySelectorAll(STYLE_SELECTOR)) {
    element.remove();
  }
  for (const element of scope.querySelectorAll(ELEMENT_SELECTOR)) {
    element.removeAttribute("data-nero");
    element.removeAttribute("data-nero-shadow");
  }
}

/**
 * Removes every mark an earlier content script left in the document. Call only
 * after that script has been told to stop, and before reading any page colour.
 */
export function removeLeftovers(doc: Document): void {
  const root = doc.documentElement;
  const found =
    root.hasAttribute("data-nero") ||
    doc.querySelector(`${STYLE_SELECTOR},${ELEMENT_SELECTOR}`) !== null;
  if (!found) {
    return;
  }
  root.removeAttribute("data-nero");
  root.removeAttribute("data-nero-designmode");
  removeRootVariables(root);
  sweep(doc);
  // Shadow trees are invisible to the queries above.
  const hosts: Element[] = Array.from(doc.querySelectorAll("*"));
  while (hosts.length > 0) {
    const shadow = hosts.pop()?.shadowRoot;
    if (shadow) {
      sweep(shadow);
      hosts.push(...shadow.querySelectorAll("*"));
    }
  }
}
