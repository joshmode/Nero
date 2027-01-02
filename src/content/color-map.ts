import {
  colorAtLuminance,
  colorForContrast,
  contrastRatio,
  ensureContrast,
  isPainted,
  mixRgb,
  parseCssColor,
  preferredTextDirection,
  relativeLuminance,
  rgb,
  rgbToCss,
  type Rgb,
  type Rgba,
} from "../shared/color";
import type { ThemeTokens } from "../shared/theme";

interface Hsl {
  h: number;
  s: number;
  l: number;
}

export function rgbToHsl(color: Rgb): Hsl {
  const red = color.r / 255;
  const green = color.g / 255;
  const blue = color.b / 255;
  const maximum = Math.max(red, green, blue);
  const minimum = Math.min(red, green, blue);
  const lightness = (maximum + minimum) / 2;

  if (maximum === minimum) {
    return { h: 0, s: 0, l: lightness };
  }

  const delta = maximum - minimum;
  const saturation =
    lightness > 0.5 ? delta / (2 - maximum - minimum) : delta / (maximum + minimum);

  let hue: number;
  if (maximum === red) {
    hue = (green - blue) / delta + (green < blue ? 6 : 0);
  } else if (maximum === green) {
    hue = (blue - red) / delta + 2;
  } else {
    hue = (red - green) / delta + 4;
  }

  return { h: hue * 60, s: saturation, l: lightness };
}

function hueToRgb(p: number, q: number, input: number): number {
  let t = input;
  if (t < 0) t += 1;
  if (t > 1) t -= 1;
  if (t < 1 / 6) return p + (q - p) * 6 * t;
  if (t < 1 / 2) return q;
  if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
  return p;
}

export function hslToRgb({ h, s, l }: Hsl): Rgb {
  const hue = (((h % 360) + 360) % 360) / 360;
  if (s === 0) {
    return rgb(l * 255, l * 255, l * 255);
  }

  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  return rgb(
    hueToRgb(p, q, hue + 1 / 3) * 255,
    hueToRgb(p, q, hue) * 255,
    hueToRgb(p, q, hue - 1 / 3) * 255,
  );
}

function tintedDarkSurface(original: Rgba, tokens: ThemeTokens): Rgb {
  const hsl = rgbToHsl(original);
  if (hsl.s < 0.14) {
    const luminance = relativeLuminance(original);
    if (luminance > 0.72) {
      return mixRgb(tokens.background, tokens.text, 0.045);
    }
    if (luminance < 0.13) {
      return mixRgb(tokens.background, original, 0.18);
    }
    return mixRgb(tokens.background, tokens.text, 0.025);
  }

  // Preserve the hue and a reduced amount of saturation of accent surfaces.
  // Converting every coloured card to the same grey is what makes badges,
  // alerts, and controls feel disconnected from the page.
  const lightness = Math.min(0.34, 0.055 + hsl.l * 0.14 + (hsl.s > 0.5 ? 0.03 : 0));
  const tint = hslToRgb({
    h: hsl.h,
    s: Math.min(0.52, Math.max(0.2, hsl.s * 0.62)),
    l: lightness,
  });
  return mixRgb(tokens.background, tint, 0.68);
}

function tintedLightSurface(original: Rgba, tokens: ThemeTokens): Rgb {
  const hsl = rgbToHsl(original);
  if (hsl.s > 0.23) {
    // Keep meaningful accent surfaces intact. Warmth should shift neutral
    // reading surfaces, not indiscriminately tint controls and images.
    return mixRgb(original, tokens.background, 0.06);
  }

  const luminance = relativeLuminance(original);
  if (luminance > 0.55) {
    return mixRgb(tokens.background, original, 0.16);
  }
  return mixRgb(tokens.background, original, 0.1);
}

export function mapSurfaceColor(original: Rgba, tokens: ThemeTokens): string {
  const mapped =
    tokens.scheme === "dark"
      ? tintedDarkSurface(original, tokens)
      : tintedLightSurface(original, tokens);
  return rgbToCss(mapped);
}

/** Every colour in a computed value; computed styles keep oklch(), lab(), color() … as written. */
const COLOR_IN_VALUE = /\b(?:rgba?|oklab|oklch|lab|lch|color)\([^()]*\)/g;

export function colorsIn(value: string): Rgba[] {
  return (value.match(COLOR_IN_VALUE) ?? [])
    .map((color) => parseCssColor(color))
    .filter((color): color is Rgba => color !== null);
}

/**
 * Whether an author background is the body of a button, badge or banner, not a
 * tint behind reading text: the author put a light label on a coloured fill, or
 * it is a control with a fill of its own. Such a fill has to stay recognisable
 * on a dark page; darkened like a panel it disappears into the card around it.
 */
export function isFilledColor(fill: Rgba, label: Rgba | null, isControl: boolean): boolean {
  const { s, l } = rgbToHsl(fill);
  const luminance = relativeLuminance(fill);
  const lightLabel =
    label !== null && relativeLuminance(label) >= 0.6 && contrastRatio(label, fill) >= 2;
  if (isControl && lightLabel && luminance < 0.3) {
    return true;
  }
  const saturated = s >= 0.45 && l >= 0.18 && l <= 0.7;
  return saturated && (isControl || (lightLabel && luminance >= 0.07 && luminance <= 0.45));
}

/** The dark-theme colour of a filled control: its own hue, clear of the page, under light text. */
export function mapFillColor(original: Rgba, tokens: ThemeTokens): string {
  if (tokens.scheme !== "dark" || tokens.direction !== "light") {
    return mapSurfaceColor(original, tokens);
  }
  const neutral = rgbToHsl(original).s < 0.14;
  const apart = neutral ? 1.7 : 2.2;
  // Bright enough to stand out from the page, dark enough for the label.
  const most = (relativeLuminance(tokens.text) + 0.05) / 4.6 - 0.05;
  const least = Math.min(most, apart * (relativeLuminance(tokens.background) + 0.05) - 0.05);
  const luminance = Math.max(least, Math.min(most, relativeLuminance(original)));
  return rgbToCss({ ...colorAtLuminance(original, luminance), a: 1 });
}

/** The edge of a text field: at least 3:1 against what is around it (WCAG 1.4.11). */
export function mapControlBorderColor(original: Rgba, surface: Rgb, tokens: ThemeTokens): string {
  if (!isPainted(original)) {
    return "transparent";
  }
  const base = parseCssColor(mapBorderColor({ ...original, a: 1 }, surface, tokens));
  return base ? rgbToCss({ ...ensureContrast(base, surface, 3.05), a: 1 }) : "transparent";
}

/** Gradients lighter than this glare on a dark page. */
const LIGHT_GRADIENT = 0.55;
const LONGEST_GRADIENT = 2000;

/** A background that is only gradients, most of it light. Images are never rewritten. */
export function isLightGradient(image: string): boolean {
  if (
    !image.includes("gradient(") ||
    image.includes("url(") ||
    image.includes("image-set(") ||
    image.length > LONGEST_GRADIENT
  ) {
    return false;
  }
  const painted = colorsIn(image).filter(isPainted);
  const weight = painted.reduce((sum, color) => sum + color.a, 0);
  const light = painted.reduce((sum, color) => sum + relativeLuminance(color) * color.a, 0);
  return weight > 0 && light / weight > LIGHT_GRADIENT;
}

/** The gradient with each stop mapped as a surface, and the colour text on it is judged against. */
export function mapGradient(image: string, tokens: ThemeTokens): { image: string; color: Rgb } {
  const stops: Rgb[] = [];
  const mapped = image.replace(COLOR_IN_VALUE, (written) => {
    const color = parseCssColor(written);
    const surface =
      color && isPainted(color) ? parseCssColor(mapSurfaceColor(color, tokens)) : null;
    if (!color || !surface) {
      return written;
    }
    stops.push(surface);
    return rgbToCss({ ...surface, a: color.a });
  });
  const mean = (channel: keyof Rgb) =>
    stops.reduce((sum, color) => sum + color[channel], 0) / Math.max(1, stops.length);
  return {
    image: mapped,
    color: stops.length ? rgb(mean("r"), mean("g"), mean("b")) : tokens.background,
  };
}

function textContrastTarget(original: Rgb, tokens: ThemeTokens): number {
  const luminance = relativeLuminance(original);
  if (luminance >= 0.48) {
    return tokens.primaryContrast;
  }
  // Dark and mid-tone author text: the page's primary and secondary text. Keep
  // the author's hierarchy by lowering the target steadily as the original gets
  // lighter, so a muted grey never ends up brighter than the primary text.
  const base = Math.max(4.5, tokens.primaryContrast * 0.7);
  return Math.max(4.5, base * (1 - 0.35 * Math.min(1, luminance / 0.48)));
}

/**
 * Maps an author text colour for the themed surface. Alpha is carried through
 * (the colour is mapped as if opaque, then painted with its original alpha);
 * colours that are effectively transparent are never repainted.
 */
export function mapTextColor(original: Rgba, surface: Rgb, tokens: ThemeTokens): string {
  if (!isPainted(original)) {
    return "transparent";
  }
  const direction = preferredTextDirection(surface);
  const target = textContrastTarget(original, tokens);
  const hsl = rgbToHsl(original);
  const saturated =
    hsl.s > 0.18
      ? hslToRgb({
          h: hsl.h,
          s: Math.min(0.72, hsl.s * 0.72),
          l: Math.max(0.62, Math.min(0.84, hsl.l)),
        })
      : original;
  const mapped = colorForContrast(saturated, surface, target, direction);
  const final = ensureContrast(mapped, surface, Math.max(4.5, target * 0.93), direction);
  return rgbToCss({ ...final, a: original.a });
}

export function mapBorderColor(original: Rgba, surface: Rgb, tokens: ThemeTokens): string {
  if (!isPainted(original)) {
    return "transparent";
  }
  const originalLuminance = relativeLuminance(original);
  const base = originalLuminance > 0.5 ? tokens.border : mixRgb(tokens.border, original, 0.16);
  const blended = mixRgb(base, surface, 0.04);
  return rgbToCss({ ...blended, a: original.a });
}

export function parseColorOrNull(value: string): Rgba | null {
  return parseCssColor(value);
}

export function opaqueColor(value: string): Rgba | null {
  const parsed = parseCssColor(value);
  return parsed && parsed.a >= 0.82 ? parsed : null;
}
