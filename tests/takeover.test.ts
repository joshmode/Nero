import { afterEach, describe, expect, it } from "vitest";
import { removeLeftovers } from "../src/content/takeover";
import { ThemeEngine } from "../src/content/theme-engine";
import { DEFAULT_THEME_CONFIG } from "../src/shared/types";

afterEach(() => {
  document.documentElement.innerHTML = "<head></head><body></body>";
  for (const { name } of [...document.documentElement.attributes]) {
    document.documentElement.removeAttribute(name);
  }
});

describe("removeLeftovers", () => {
  it("clears an earlier script's marks, including in shadow roots, and keeps the page's own", () => {
    const root = document.documentElement;
    root.setAttribute("data-nero", "semantic");
    root.setAttribute("style", "--nero-bg: #111; color: red;");
    document.head.innerHTML = '<style id="nero-theme-styles" data-nero-ignore></style>';
    document.body.innerHTML = '<p id="a" class="x" data-nero="t4">x</p><div id="host"></div>';
    const host = document.getElementById("host")!;
    host.setAttribute("data-nero-shadow", "");
    const shadow = host.attachShadow({ mode: "open" });
    shadow.innerHTML =
      '<style data-nero-ignore data-nero-shadow-style></style><i data-nero="t1"></i>';

    removeLeftovers(document);
    expect(root.hasAttribute("data-nero")).toBe(false);
    expect(root.getAttribute("style")).toBe("color: red;");
    expect(document.getElementById("nero-theme-styles")).toBeNull();
    expect(document.body.innerHTML).toBe('<p id="a" class="x">x</p><div id="host"></div>');
    expect(shadow.innerHTML).toBe("<i></i>");
  });

  it("leaves an untouched page alone", () => {
    document.body.innerHTML = '<p class="x" style="color: red">x</p>';
    const before = document.documentElement.outerHTML;
    removeLeftovers(document);
    expect(document.documentElement.outerHTML).toBe(before);
  });
});

describe("ThemeEngine.abandon", () => {
  it("removes only its own style and never touches attributes", () => {
    document.body.innerHTML = '<div style="background:#fff"><p style="color:#222">x</p></div>';
    const engine = new ThemeEngine();
    engine.apply(DEFAULT_THEME_CONFIG);
    engine.flush();
    const marked = document.body.innerHTML;
    expect(marked).toContain("data-nero");

    engine.abandon();
    expect(document.getElementById("nero-theme-styles")).toBeNull();
    expect(document.body.innerHTML).toBe(marked);
    expect(document.documentElement.getAttribute("data-nero")).toBe("semantic");
    // Nothing brings it back.
    engine.apply({ ...DEFAULT_THEME_CONFIG, warmth: 80 });
    engine.destroy();
    expect(document.body.innerHTML).toBe(marked);
    expect(document.getElementById("nero-theme-styles")).toBeNull();
    expect(document.documentElement.getAttribute("data-nero")).toBe("semantic");
  });
});
