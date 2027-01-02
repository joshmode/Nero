/**
 * Black logos and icons that are pictures (an <img>, or a CSS background) have
 * no colour to map, so on a dark page they vanish. Where the browser lets the
 * pixels be read, the ones that are dark artwork on a transparent background
 * are marked to be turned light. A logo from another site cannot be read
 * without fetching it, which Nero never does: one that sat on a light surface
 * gets that surface back behind it. Photographs are never touched.
 */

/** Token of artwork to be turned light. */
export const LIFT_TOKEN = "al";
/** Token of an unreadable logo to be given a light backing. */
export const BACKING_TOKEN = "ap";

export type ArtworkToken = typeof LIFT_TOKEN | typeof BACKING_TOKEN;

/** Boxes larger than this are pictures, not logos or icons. */
const MAX_WIDTH = 420;
const MAX_HEIGHT = 180;
const MIN_SIDE = 8;
/** Side of the bitmap a picture is judged from. */
const SAMPLE = 48;
/** Pictures read per page. */
const MAX_READS = 300;

/** Relative luminance of sRGB bytes. */
function luminance(red: number, green: number, blue: number): number {
  const linear = (byte: number) => {
    const value = byte / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * linear(red) + 0.7152 * linear(green) + 0.0722 * linear(blue);
}

/**
 * Whether RGBA bytes are flat dark artwork on nothing: a see-through
 * background, mostly dark paint, next to no light paint, and few distinct
 * colours (a photograph has many).
 */
export function isDarkArtwork(data: Uint8ClampedArray): boolean {
  let clear = 0;
  let paint = 0;
  let dark = 0;
  let light = 0;
  const shades = new Map<number, number>();
  for (let index = 0; index < data.length; index += 4) {
    const alpha = data[index + 3]!;
    if (alpha < 32) {
      clear += 1;
      continue;
    }
    const red = data[index]!;
    const green = data[index + 1]!;
    const blue = data[index + 2]!;
    const weight = alpha / 255;
    const level = luminance(red, green, blue);
    paint += weight;
    if (level < 0.09) dark += weight;
    if (level > 0.5) light += weight;
    const shade = ((red >> 6) << 4) | ((green >> 6) << 2) | (blue >> 6);
    shades.set(shade, (shades.get(shade) ?? 0) + weight);
  }
  if (clear * 10 < data.length / 4 || paint < 4) {
    return false;
  }
  const main = [...shades.values()]
    .sort((a, b) => b - a)
    .slice(0, 3)
    .reduce((sum, value) => sum + value, 0);
  return dark >= paint * 0.5 && light <= paint * 0.05 && main >= paint * 0.85;
}

type Verdict = "dark" | "other" | "unreadable";

/** What is behind an element: the colour Nero paints there, and the author's. */
export interface Behind {
  readonly dark: boolean;
  readonly authorLight: boolean;
}

export interface ArtworkHost {
  /** Null when Nero leaves the place as authored. */
  behind(element: Element): Behind | null;
  /** The element's token changed; write its marks. */
  mark(element: Element): void;
}

const LOGO_HINT = /logo|wordmark|brandmark/i;

function namesLogo(element: Element): boolean {
  for (
    let node: Element | null = element, up = 0;
    node && up < 3;
    node = node.parentElement, up++
  ) {
    const hints = [
      node.id,
      node.getAttribute("class"),
      node.getAttribute("alt"),
      node.getAttribute("aria-label"),
      up === 0 ? node.getAttribute("src") : null,
    ];
    if (hints.some((hint) => hint && !hint.startsWith("data:") && LOGO_HINT.test(hint))) {
      return true;
    }
  }
  return false;
}

/** The one url() of a background-image value, or "". */
function onlyUrl(image: string): string {
  const match = image.match(/^url\("((?:[^"\\]|\\.)*)"\)$/);
  return match?.[1]?.replace(/\\(.)/g, "$1") ?? "";
}

/** Nothing is drawn in the box but its background. */
function isPicturebox(element: Element, style: CSSStyleDeclaration): boolean {
  if (element.childElementCount > 0) {
    return false;
  }
  const hidden =
    Number.parseFloat(style.textIndent) < -200 || Number.parseFloat(style.fontSize) === 0;
  return hidden || !element.textContent?.trim();
}

export class Artwork {
  private readonly pending = new Set<Element>();
  private readonly seen = new Set<Element>();
  private readonly tokens = new Map<Element, ArtworkToken>();
  private readonly verdicts = new Map<string, Verdict>();
  private reads = 0;

  constructor(
    private readonly win: Window & typeof globalThis,
    private readonly host: ArtworkHost,
  ) {}

  /** `changed`: the element's picture may be a new one. */
  add(element: Element, changed = false): void {
    if (changed || !this.seen.has(element)) {
      this.seen.add(element);
      this.pending.add(element);
    }
  }

  /** The surfaces changed (another theme): judge everything again. */
  recheck(): void {
    for (const element of this.seen) {
      this.pending.add(element);
    }
  }

  forget(element: Element): void {
    this.seen.delete(element);
    this.pending.delete(element);
    this.tokens.delete(element);
  }

  get waiting(): boolean {
    return this.pending.size > 0;
  }

  tokenOf(element: Element): ArtworkToken | undefined {
    return this.tokens.get(element);
  }

  /** Elements carrying a mark. */
  marked(): IterableIterator<Element> {
    return this.tokens.keys();
  }

  clear(): void {
    this.seen.clear();
    this.pending.clear();
    this.tokens.clear();
  }

  /** Looks at everything added since the last call. */
  check(): void {
    const elements = [...this.pending];
    this.pending.clear();
    for (const element of elements) {
      if (!element.isConnected) {
        this.forget(element);
      } else if (element.localName === "img") {
        this.checkImage(element as HTMLImageElement);
      } else {
        this.checkBackground(element);
      }
    }
  }

  private fits(width: number, height: number): boolean {
    return width >= MIN_SIDE && height >= MIN_SIDE && width <= MAX_WIDTH && height <= MAX_HEIGHT;
  }

  private checkImage(image: HTMLImageElement): void {
    if (!image.complete || !image.naturalWidth) {
      return; // Its load event brings it back.
    }
    const box = image.getBoundingClientRect();
    const drawn = box.width > 0 && box.height > 0;
    const width = drawn ? box.width : image.naturalWidth;
    const height = drawn ? box.height : image.naturalHeight;
    // A filter of the page's own (a greyed-out partner logo) stays as it is.
    const filtered =
      !this.tokens.has(image) && this.win.getComputedStyle(image).filter.match(/\(/) !== null;
    const source = image.currentSrc || image.src;
    if (!source || filtered || !this.fits(width, height)) {
      this.assign(image, undefined);
      return;
    }
    const verdict =
      this.verdicts.get(source) ??
      this.read(source, image, image.naturalWidth, image.naturalHeight);
    this.decide(image, verdict);
  }

  private checkBackground(element: Element): void {
    const style = this.win.getComputedStyle(element);
    const source = onlyUrl(style.backgroundImage);
    const box = element.getBoundingClientRect();
    if (
      !source ||
      !this.fits(box.width, box.height) ||
      style.backgroundRepeat !== "no-repeat" ||
      !/rgba\(.*,\s*0\)|transparent/.test(style.backgroundColor) ||
      (!this.tokens.has(element) && style.filter.includes("(")) ||
      !isPicturebox(element, style)
    ) {
      return;
    }
    const known = this.verdicts.get(source);
    if (known) {
      this.decide(element, known);
      return;
    }
    if (source.startsWith("data:")) {
      this.probe(element, source, source);
      return;
    }
    // Only from the browser's cache: asking the server again would be a request
    // the page did not make.
    this.win
      .fetch(source, { cache: "only-if-cached", mode: "same-origin" })
      .then((response) => (response.ok ? response.blob() : Promise.reject(response.status)))
      .then((blob) => {
        const copy = URL.createObjectURL(blob);
        this.probe(element, source, copy, () => URL.revokeObjectURL(copy));
      })
      // Another origin, or not kept by the browser.
      .catch(() => this.decide(element, "unreadable"));
  }

  /** Reads the background picture of `element` from `address`, a copy that needs no request. */
  private probe(element: Element, source: string, address: string, done?: () => void): void {
    const picture = new this.win.Image();
    picture.onload = () => {
      if (element.isConnected) {
        this.decide(
          element,
          this.read(
            source,
            picture,
            picture.naturalWidth || SAMPLE,
            picture.naturalHeight || SAMPLE,
          ),
        );
      }
      done?.();
    };
    // The page's policy does not allow the copy.
    picture.onerror = () => {
      this.decide(element, "unreadable");
      done?.();
    };
    picture.src = address;
  }

  private read(source: string, picture: CanvasImageSource, width: number, height: number): Verdict {
    if (this.reads >= MAX_READS) {
      return "other";
    }
    this.reads += 1;
    const scale = Math.min(1, SAMPLE / Math.max(width, height));
    const canvas = this.win.document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    let verdict: Verdict = "other";
    try {
      const context = canvas.getContext("2d", { willReadFrequently: true });
      if (context) {
        context.drawImage(picture, 0, 0, canvas.width, canvas.height);
        const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
        verdict = isDarkArtwork(data) ? "dark" : "other";
      }
    } catch {
      // The picture is from another origin: the browser will not show it to us.
      verdict = "unreadable";
    }
    this.verdicts.set(source, verdict);
    return verdict;
  }

  private decide(element: Element, verdict: Verdict): void {
    const behind = verdict === "other" ? null : this.host.behind(element);
    let token: ArtworkToken | undefined;
    if (behind?.dark) {
      if (verdict === "dark") {
        token = LIFT_TOKEN;
      } else if (verdict === "unreadable" && behind.authorLight && namesLogo(element)) {
        token = BACKING_TOKEN;
      }
    }
    this.assign(element, token);
  }

  private assign(element: Element, token: ArtworkToken | undefined): void {
    if (this.tokens.get(element) === token) {
      return;
    }
    if (token) {
      this.tokens.set(element, token);
    } else {
      this.tokens.delete(element);
    }
    this.host.mark(element);
  }
}
