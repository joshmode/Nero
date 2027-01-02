import { describe, expect, it } from "vitest";
import { isDarkArtwork } from "../src/content/artwork";

type Pixel = [number, number, number, number];

/** A 32×32 bitmap painted by `paint`. */
function bitmap(paint: (x: number, y: number) => Pixel): Uint8ClampedArray {
  const data = new Uint8ClampedArray(32 * 32 * 4);
  for (let y = 0; y < 32; y += 1) {
    for (let x = 0; x < 32; x += 1) {
      data.set(paint(x, y), (y * 32 + x) * 4);
    }
  }
  return data;
}

const CLEAR: Pixel = [0, 0, 0, 0];
const inside = (x: number, y: number) => x > 6 && x < 26 && y > 6 && y < 26;
const on = (colour: Pixel) => bitmap((x, y) => (inside(x, y) ? colour : CLEAR));

describe("dark artwork", () => {
  it("is black or dark grey drawn on nothing", () => {
    expect(isDarkArtwork(on([0, 0, 0, 255]))).toBe(true);
    expect(isDarkArtwork(on([36, 41, 47, 255]))).toBe(true);
  });

  it("includes a dark wordmark with a coloured mark", () => {
    const logo = bitmap((x, y) =>
      inside(x, y) ? (x < 13 ? [9, 105, 218, 255] : [17, 17, 17, 255]) : CLEAR,
    );
    expect(isDarkArtwork(logo)).toBe(true);
  });

  it("is not artwork that is already visible on a dark page", () => {
    expect(isDarkArtwork(on([255, 255, 255, 255]))).toBe(false);
    expect(isDarkArtwork(on([230, 60, 60, 255]))).toBe(false);
    // Dark with white parts: turning it over would lose the white.
    const badge = bitmap((x, y) =>
      inside(x, y) ? (x < 16 ? [0, 0, 0, 255] : [255, 255, 255, 255]) : CLEAR,
    );
    expect(isDarkArtwork(badge)).toBe(false);
  });

  it("is not a picture with its own backdrop, a photograph or an empty image", () => {
    expect(isDarkArtwork(bitmap(() => [10, 10, 10, 255]))).toBe(false);
    const photo = bitmap((x, y) =>
      inside(x, y) ? [(x * 37) % 90, (y * 53) % 90, ((x + y) * 29) % 90, 255] : CLEAR,
    );
    expect(isDarkArtwork(photo)).toBe(false);
    expect(isDarkArtwork(bitmap(() => CLEAR))).toBe(false);
  });
});
