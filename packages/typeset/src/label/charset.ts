/**
 * The declared character set of a label. A label with only its characters can get its width from a bound, with no measure.
 */
import type { TextMeasurer } from "./measurer.ts";

/** The digits, as a value for `createTextCharset`. */
export const DIGITS = "0123456789";

/** The printable characters of ASCII with the space, as a value for `createTextCharset`. */
export const PRINTABLE_ASCII = " !\"#$%&'()*+,-./0123456789:;<=>?@ABCDEFGHIJKLMNOPQRSTUVWXYZ[\\]^_`abcdefghijklmnopqrstuvwxyz{|}~";

/** The scripts of a member of a character set. The characters of other scripts can join or change their shape, so their advances do not add. */
const SIMPLE_SCRIPT = /^[\p{Script=Common}\p{Script=Latin}\p{Script=Greek}\p{Script=Cyrillic}\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]$/u;

/** The characters that are not plain advances: marks, control and format characters, emoji parts, and each white space but the space. */
const NOT_AN_ADVANCE = /[\p{M}\p{C}\p{Extended_Pictographic}\p{Emoji_Modifier}\p{Regional_Indicator}]|[^\S ]/u;

/** The largest count of fonts in the memo of a character set for one measurer. */
const CHARSET_FONTS = 64;

/** The options of `createTextCharset`. */
export interface TextCharsetOptions {
  /**
   * The largest width that two neighbor characters add to the sum of their advances, as a share of the largest advance. The default is 0.
   * A kerning pair that is narrower adds no width. Give a value for a font with kerning pairs or ligatures that are wider.
   */
  readonly pairMargin?: number;
}

/** A declared character set. A caller asks for it with `createTextCharset`. It is frozen, so `createTextLayoutCache` can use its identity as a key. */
export interface TextCharset {
  readonly characters: string;
  /** This function tells if each code point of the text is a member of the set. */
  covers(text: string): boolean;
  /**
   * This function gives the bound of one UTF-16 code unit of a member in the font, in units of 1/`TEXT_UNITS` pixel.
   * It measures each member once for a measurer with `generation`, and again after a `reset`. It measures on each call for a different measurer.
   * It gives `undefined` when a member has no positive finite advance: that is a gap in the font.
   */
  unit(font: string, measurer: TextMeasurer): number | undefined;
}

/**
 * This function gives a declared character set. A member is one code point with a plain advance.
 * A tab, a line break, a soft hyphen, a zero-width character, a combining mark, an emoji part or a bidirectional control gives a `RangeError`.
 * A letter of a script that joins or changes its shape, for example Arabic or Devanagari, also gives a `RangeError`. A label with this letter gets a measure.
 */
export function createTextCharset(characters: string, options: TextCharsetOptions = {}): TextCharset {
  const pairMargin = options.pairMargin ?? 0;
  if (!(Number.isFinite(pairMargin) && pairMargin >= 0)) throw new RangeError(`createTextCharset: pairMargin is a finite number of 0 or more, not ${pairMargin}.`);
  const members = new Set(characters);
  if (members.size === 0) throw new RangeError("createTextCharset: the set has no character.");
  for (const c of members) {
    if (NOT_AN_ADVANCE.test(c) || !SIMPLE_SCRIPT.test(c)) throw new RangeError(`createTextCharset: U+${c.codePointAt(0)!.toString(16).toUpperCase()} is not a plain advance.`);
  }
  /** This function gives the bound of one character. The added unit holds the rounding of each advance, so a sum of rounded segments stays under the bound. */
  const scan = (font: string, measurer: TextMeasurer): number | undefined => {
    let largest = 0;
    for (const c of members) {
      const units = measurer.advance(c, font);
      if (!(Number.isFinite(units) && units > 0)) return undefined;
      largest = Math.max(largest, units);
    }
    return Math.ceil((largest + 1) * (1 + pairMargin));
  };
  const memo = new WeakMap<TextMeasurer, Map<string, { readonly generation: number; readonly unit: number | undefined }>>();
  return Object.freeze({
    characters,
    covers(text: string): boolean {
      for (const c of text) if (!members.has(c)) return false;
      return true;
    },
    unit(font: string, measurer: TextMeasurer): number | undefined {
      const generation = measurer.generation?.();
      // A measurer without `generation` does not tell of a change of its advances, so a memo can keep a low bound.
      if (generation === undefined) return scan(font, measurer);
      let fonts = memo.get(measurer);
      if (fonts === undefined) {
        fonts = new Map();
        memo.set(measurer, fonts);
      }
      const known = fonts.get(font);
      if (known?.generation === generation) return known.unit;
      const unit = scan(font, measurer);
      if (fonts.size >= CHARSET_FONTS) fonts.delete(fonts.keys().next().value!);
      fonts.set(font, { generation, unit });
      return unit;
    },
  });
}
