/**
 * The measurer of a label: the advance of each segment in whole units, with a cache. The host gives the advance function.
 */
import type { AdvanceFn } from "../measurer/advance.ts";

/** The count of the units in one pixel. Each advance is a whole number of units, so each sum is exact and each port gets the same pixels. */
export const TEXT_UNITS = 64;

/** The counts of a measurer: the requests, the cache hits and the calls of the advance function. */
export interface MeasurerStats {
  /** The count of the requests. */
  readonly requests: number;
  /** The count of the requests that the cache answered. */
  readonly hits: number;
  /** The count of the calls of the advance function. */
  readonly calls: number;
}

/** A measurer: the advance of a segment in a font, in whole units of 1/`TEXT_UNITS` pixel, with a cache. */
export interface TextMeasurer {
  /** This function gives the advance of the segment in the font, in units. */
  advance(segment: string, font: string): number;
  /** This function gives the counts since the start or since the last `reset`. */
  stats(): MeasurerStats;
  /** This function clears the cache and the counts. */
  reset(): void;
  /** This function gives the count of the `reset` calls. A `TextLayoutCache` reads it, and it does not give a layout from before a reset. */
  generation?(): number;
}

/** The options of `createMeasurer`. */
export interface MeasurerOptions {
  /** The count of the cache entries. The default is 10000. With 0, the measurer has no cache. */
  readonly maxEntries?: number;
}

/** This function gives the key of a font: the font string with its white space collapsed and trimmed. */
export function fontKey(font: string): string {
  return font.trim().replace(/\s+/g, " ");
}

/**
 * This function gives a measurer with a cache keyed by the font and the segment.
 * The cache removes its oldest entry when it is full. The advance function rounds each width to whole units.
 */
export function createMeasurer(measure: AdvanceFn, options: MeasurerOptions = {}): TextMeasurer {
  const max = options.maxEntries ?? 10000;
  if (!(Number.isInteger(max) && max >= 0)) throw new RangeError(`createMeasurer: maxEntries is an integer of 0 or more, not ${max}.`);
  const cache = new Map<string, number>();
  let requests = 0;
  let hits = 0;
  let calls = 0;
  let generation = 0;
  return {
    advance(segment, font) {
      requests++;
      const key = `${fontKey(font)}\u0000${segment}`;
      const known = cache.get(key);
      if (known !== undefined) {
        hits++;
        return known;
      }
      calls++;
      const px = measure(segment, font);
      if (!Number.isFinite(px) || px < 0) throw new RangeError(`The advance of "${segment}" in "${font}" is ${px}, not a finite number of 0 or more.`);
      const units = Math.round(px * TEXT_UNITS);
      if (max > 0) {
        if (cache.size >= max) cache.delete(cache.keys().next().value!);
        cache.set(key, units);
      }
      return units;
    },
    stats: () => ({ requests, hits, calls }),
    reset() {
      cache.clear();
      requests = 0;
      hits = 0;
      calls = 0;
      generation++;
    },
    generation: () => generation,
  };
}

/** The part of a canvas context that `canvasAdvance` uses. */
export interface CanvasTextContext {
  font: string;
  measureText(text: string): { readonly width: number };
}

/** This function gives the advance function of a canvas context. It sets `font` only when the font changes, because a browser parses each new font string. */
export function canvasAdvance(context: CanvasTextContext): AdvanceFn {
  let current: string | undefined;
  return (text, font) => {
    if (font !== current) {
      context.font = font;
      current = font;
    }
    return context.measureText(text).width;
  };
}
