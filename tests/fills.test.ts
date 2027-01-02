import { describe, expect, it } from "vitest";
import {
  isFilledColor,
  isLightGradient,
  mapControlBorderColor,
  mapFillColor,
  mapGradient,
  mapSurfaceColor,
  parseColorOrNull,
} from "../src/content/color-map";
import { cloneDefaultPreferences } from "../src/shared/config";
import { contrastRatio, type Rgba } from "../src/shared/color";
import { buildThemeTokens } from "../src/shared/theme";

const built = buildThemeTokens(cloneDefaultPreferences().defaults);
if (!built) {
  throw new Error("default tokens unavailable");
}
const tokens = built;

const color = (css: string): Rgba => parseColorOrNull(css) as Rgba;
const white = color("#ffffff");
const dark = color("#212529");
/** What a white card becomes. */
const card = color(mapSurfaceColor(white, tokens));

describe("filled controls", () => {
  it.each(["#0969da", "#cf222e", "#198754", "#6f42c1", "#0a58ca"])(
    "%s with a light label stays visible on a card and readable under light text",
    (fill) => {
      expect(isFilledColor(color(fill), white, false)).toBe(true);
      const mapped = color(mapFillColor(color(fill), tokens));
      expect(contrastRatio(mapped, card)).toBeGreaterThanOrEqual(2);
      expect(contrastRatio(tokens.text, mapped)).toBeGreaterThanOrEqual(4.5);
    },
  );

  it("treats a bright saturated button with a dark label as filled, but not a panel", () => {
    expect(isFilledColor(color("#ffc107"), dark, true)).toBe(true);
    expect(isFilledColor(color("#ffc107"), dark, false)).toBe(false);
  });

  it("leaves pale tints, greys and deep shades to the surface mapping", () => {
    expect(isFilledColor(color("#e7f1ff"), white, false)).toBe(false);
    expect(isFilledColor(color("#f6f8fa"), dark, true)).toBe(false);
    expect(isFilledColor(color("#0b1220"), white, false)).toBe(false);
  });

  it("keeps a black button with a light label apart from the page", () => {
    expect(isFilledColor(color("#111111"), white, true)).toBe(true);
    const mapped = color(mapFillColor(color("#111111"), tokens));
    expect(contrastRatio(mapped, card)).toBeGreaterThanOrEqual(1.4);
    expect(contrastRatio(tokens.text, mapped)).toBeGreaterThanOrEqual(4.5);
    // A black header is not a button.
    expect(isFilledColor(color("#111111"), white, false)).toBe(false);
  });
});

describe("form field borders", () => {
  it.each(["#dddddd", "#ced4da", "#767676", "#000000"])(
    "a %s border is at least 3:1 against what is around it",
    (border) => {
      const mapped = color(mapControlBorderColor(color(border), card, tokens));
      expect(contrastRatio(mapped, card)).toBeGreaterThanOrEqual(3);
    },
  );
});

describe("light gradients", () => {
  const light = "linear-gradient(rgb(255, 255, 255), rgb(238, 238, 238))";

  it("knows a light gradient from a coloured or dark one", () => {
    expect(isLightGradient(light)).toBe(true);
    expect(isLightGradient("linear-gradient(90deg, rgb(9, 105, 218), rgb(111, 66, 193))")).toBe(
      false,
    );
    expect(isLightGradient("linear-gradient(rgb(15, 12, 41), rgb(36, 36, 62))")).toBe(false);
    expect(isLightGradient("linear-gradient(rgba(0, 0, 0, 0), rgb(255, 255, 255))")).toBe(true);
  });

  it("never rewrites an image", () => {
    expect(isLightGradient(`url("a.png"), ${light}`)).toBe(false);
    expect(isLightGradient("none")).toBe(false);
  });

  it("darkens every stop and keeps the shape and the alpha", () => {
    const mapped = mapGradient(
      "linear-gradient(90deg, rgba(255, 255, 255, 0) 0%, rgb(255, 255, 255) 80%)",
      tokens,
    );
    expect(mapped.image.startsWith("linear-gradient(90deg, rgba(")).toBe(true);
    expect(mapped.image).toContain(", 0) 0%");
    expect(mapped.image).toContain("80%)");
    expect(contrastRatio(tokens.text, mapped.color)).toBeGreaterThanOrEqual(4.5);
  });
});
