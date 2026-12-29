/**
 * The layout of a label: its lines and its box, from the words, a breaker and a measurer.
 */
import { adjustmentRatios, breakers, linesOf, type Box, type Glue, type Item, type Penalty } from "../breaking.ts";
import { graphemes } from "../segmentation.ts";
import type { TextCharset } from "./charset.ts";
import { TEXT_UNITS, type TextMeasurer } from "./measurer.ts";
import { canReorder, orderLines, type AddedLine, type TextBidi, type TextDirection } from "./order.ts";
import { joinWords, spacesOf, splitWords, wordsOf, type Word } from "./words.ts";

/** The count of the clusters that the cut drops one at a time, before it doubles the drop. */
const SINGLE_DROPS = 4;

/**
 * This function gives the count of clusters to drop from the end of a line, so that `fits(kept)` is true. `count` is the count of the clusters of the line.
 * It drops one cluster at a time for the first `SINGLE_DROPS` tests, because most cuts drop few clusters.
 * Then it doubles the drop until the line fits, and it halves the range between the last two drops. Thus a long word needs few tests.
 * With no kept cluster, it does not test the line.
 */
function clustersToDrop(count: number, fits: (kept: number) => boolean): number {
  let misses = -1;
  let drop = 0;
  while (drop < count && !fits(count - drop)) {
    misses = drop;
    drop = Math.min(count, drop < SINGLE_DROPS ? drop + 1 : 2 * drop);
  }
  // The line does not fit after a drop of `misses` clusters, and it fits after a drop of `drop` clusters.
  while (drop - misses > 1) {
    const middle = Math.floor((misses + drop) / 2);
    if (fits(count - middle)) drop = middle;
    else misses = middle;
  }
  return drop;
}

/** The source of the width of a label. The option `sizing` of `layoutText` tells each value. */
export type TextSizing = "exact" | "bound-first" | "bound";

/** The options of `layoutText`. All lengths are in pixels. */
export interface TextLayoutOptions {
  readonly font: string;
  readonly measurer: TextMeasurer;
  /** The line height. A finite number above 0. */
  readonly lineHeight: number;
  /** The width of the lines of a text that does not fit on one line. Without it, the text stays on one line. */
  readonly wrapWidth?: number;
  /** The count of the lines. The last line that stays gets the ellipsis. The default is no limit. */
  readonly maxLines?: number;
  /** The count of the grapheme clusters. A longer text keeps `maxChars` clusters with the ellipsis at the end. The default is no limit. */
  readonly maxChars?: number;
  /** The text at the end of a cut text. The default is "…". */
  readonly ellipsis?: string;
  /** The space that the box adds to the width of the text. The default is 0. */
  readonly padding?: number;
  /** The smallest width of a box with one line. The default is 0. */
  readonly minWidth?: number;
  /** The largest width of a box with one line. A text that does not fit wraps at `wrapWidth`. The default is `wrapWidth` plus the padding, or no limit without `wrapWidth`. */
  readonly maxWidth?: number;
  /**
   * The break of a word that is wider than a line. `keep` (the default) keeps the word whole, and the line overflows.
   * `anywhere` breaks it between two grapheme clusters, as the CSS `overflow-wrap: anywhere`.
   */
  readonly wordBreak?: "keep" | "anywhere";
  /**
   * The line breaker of `./breaking`. `greedy` (the default) fills each line, as a browser. `total-fit` (Knuth and Plass)
   * makes the lines more equal. `balanced` keeps the greedy line count with the least width.
   */
  readonly breaker?: "greedy" | "total-fit" | "balanced";
  /**
   * The source of the width of a label. `exact` (the default) measures each label.
   * `bound-first` keeps a label of `charset` on one line with no measure when its bound fits. It measures each other label.
   * `bound` sizes each label of `charset` from its bound, also when the label wraps. A label that has a character out of `charset` gets a measure in all modes.
   */
  readonly sizing?: TextSizing;
  /** The declared character set of `sizing`. `bound-first` and `bound` need it, and `exact` does not read it. */
  readonly charset?: TextCharset;
  /**
   * The stretch and the shrink of each space of a text that wraps, as a share of the width of a space. TeX uses a stretch of 0.5 and a shrink of 1/3.
   * With this option, `total-fit` chooses the lines with the adjustment ratio, and the layout gives the ratio of each line in `ratios`.
   * Without it, a space does not stretch or shrink.
   */
  readonly justify?: TextJustify;
  /**
   * The hyphenation hook of `paragraphOf`. It gives the offsets in a word where a break with a hyphen is possible.
   * A line that ends at such an offset ends with "-". The subpaths `./hyphen/<language>` give a hook for each language.
   * This entry imports no pattern set. Without the option, a word does not break at a hyphen.
   */
  readonly hyphenate?: (word: string) => readonly number[];
  /**
   * The direction of the text for the visual order of its lines. `auto` (the default) takes the direction of the first strong character, as `dir="auto"` in HTML.
   * `ltr` and `rtl` set the direction. The option does not change the lines or the widths.
   */
  readonly direction?: TextDirection;
}

/** The stretch and the shrink of each space of a justified layout, as a share of the width of a space. */
export interface TextJustify {
  /** A finite number of 0 or more. */
  readonly stretch: number;
  /** A finite number from 0 to 1, because a space cannot be narrower than 0. */
  readonly shrink: number;
}

/** The layout of a text: its lines and its box. */
export interface TextLayout {
  /** The lines of the text. */
  readonly lines: readonly string[];
  /** The width of each line, in pixels. Each width is a whole number of units of 1/`TEXT_UNITS` pixel. */
  readonly widths: readonly number[];
  /** The count of the lines. */
  readonly lineCount: number;
  /** The width of the box: the text and the padding. */
  readonly width: number;
  /** The height of all the lines. */
  readonly height: number;
  /** The width of the lines, or `undefined` for a text on one line. */
  readonly wrapWidth?: number;
  /** `true` when `maxChars` or `maxLines` cut the text. */
  readonly truncated: boolean;
  /** `true` when the widths and the box come from the bound of a character set. Each width is then at or above the measured width. A measured layout does not have this field. */
  readonly bounded?: true;
  /**
   * The adjustment ratio of each line of a text that wraps with the option `justify`. A renderer adds `ratio × stretch × space` to each space of the
   * line, or `ratio × shrink × space` when the ratio is negative. The last line does not stretch, so its ratio is not more than 0.
   * The ratio is infinite for a line with free space and no space to stretch.
   * A layout without `justify`, or a text that fits on one line at its natural width, does not have this field.
   */
  readonly ratios?: readonly number[];
  /**
   * The direction of the text, and the levels and the visual order of each line by UAX #9.
   * The text of `lines` stays in its logical order, because a canvas and a browser put it in the visual order.
   * A renderer that draws each character or each run at its own place reads this field.
   * A text with no right-to-left character and no bidirectional control keeps its logical order. It does not have this field, except with the direction `rtl`.
   */
  readonly bidi?: TextBidi;
}

/** A forced break: a penalty with no text, no width and the cost `-Infinity`. */
const FORCED: Penalty = { type: "penalty", text: "", width: 0, cost: -Infinity, flagged: false };

/** The glue between two words with no white space between them, for example after a hyphen or between two CJK characters. A line can end there. */
const NO_GAP: Item = { type: "glue", text: "", width: 0 };

/** The cost of a break at a hyphen: 50, as in TeX and in `paragraphOf`. */
const HYPHEN_COST = 50;

/**
 * This function gives the hyphen places of a word from the hook, sorted, with no repeat.
 * It keeps only the offsets between two grapheme clusters, so a place inside a surrogate pair or before a mark does not split a cluster.
 */
function hyphenPlaces(word: string, hyphenate: (word: string) => readonly number[]): number[] {
  const edges = new Set<number>();
  let at = 0;
  for (const cluster of graphemes(word)) edges.add((at += cluster.length));
  const places = hyphenate(word).filter((o) => o > 0 && o < word.length && edges.has(o));
  return [...new Set(places)].sort((a, b) => a - b);
}

/** This function gives the units of a segment: the bound for one character times the length, or a measure when there is no bound. */
function advanceOf(segment: string, font: string, measurer: TextMeasurer, bound: number | undefined): number {
  return bound === undefined ? measurer.advance(segment, font) : segment.length * bound;
}

/** This function gives the box of a part of a word. */
function boxOf(part: { readonly text: string; readonly width: number }): Box {
  return { type: "box", text: part.text, width: part.width };
}

/** A line of a layout, with its width in units. */
interface Line {
  text: string;
  units: number;
  /** The count of the UTF-16 units at the end that the layout added, and if they are a hyphen. */
  added: number;
  hyphen: boolean;
}

/** This function throws a `RangeError` for a number option of `layoutText` that has no sense. Such a number gives `NaN`, an infinite box, a negative box, or a cut that does not happen. */
function checkNumbers(options: TextLayoutOptions): void {
  const bad = (name: string, rule: string, value: unknown): never => {
    throw new RangeError(`layoutText: ${name} is ${rule}, not ${String(value)}.`);
  };
  const { wrapWidth, padding, minWidth, maxWidth, maxLines, maxChars } = options;
  if (wrapWidth !== undefined && !(Number.isFinite(wrapWidth) && wrapWidth > 0)) bad("wrapWidth", "a finite number above 0", wrapWidth);
  if (padding !== undefined && !(Number.isFinite(padding) && padding >= 0)) bad("padding", "a finite number of 0 or more", padding);
  if (minWidth !== undefined && !(Number.isFinite(minWidth) && minWidth >= 0)) bad("minWidth", "a finite number of 0 or more", minWidth);
  if (maxWidth !== undefined && !(typeof maxWidth === "number" && maxWidth >= 0)) bad("maxWidth", "a number of 0 or more", maxWidth);
  // Infinity is the default of each: it means no limit.
  if (maxLines !== undefined && !(maxLines === Infinity || (Number.isInteger(maxLines) && maxLines >= 1))) bad("maxLines", "a whole number of 1 or more", maxLines);
  if (maxChars !== undefined && !(maxChars === Infinity || (Number.isInteger(maxChars) && maxChars >= 1))) bad("maxChars", "a whole number of 1 or more", maxChars);
}

/**
 * This function lays out a text. It cuts the text to `maxChars`. It keeps the text on one line when it fits in `maxWidth`. Else it breaks the text into lines of `wrapWidth`.
 *
 * The breaker comes from `./breaking`. The default is greedy, as a browser with `white-space: normal`.
 * It collapses each run of white space to one space, and a line does not count its last space.
 * The width of a word is the sum of the advances of its segments. `docs/LABEL.md` gives the rules and the error of this sum.
 *
 * The option `sizing` replaces a measure with the bound of a declared character set. A caller that does not set it gets each measured result.
 */
export function layoutText(text: string, options: TextLayoutOptions): TextLayout {
  const { font, measurer, lineHeight } = options;
  if (!(Number.isFinite(lineHeight) && lineHeight > 0)) throw new RangeError(`layoutText: lineHeight is a finite number above 0, not ${lineHeight}.`);
  checkNumbers(options);
  const ellipsis = options.ellipsis ?? "…";
  const padding = options.padding ?? 0;
  const keep = (options.wordBreak ?? "keep") === "keep";
  const name = options.breaker ?? "greedy";
  if (!Object.hasOwn(breakers, name)) throw new RangeError(`layoutText: breaker is "greedy", "total-fit" or "balanced", not ${String(name)}.`);
  const breaker = breakers[name];
  const sizing = options.sizing ?? "exact";
  if (sizing !== "exact" && sizing !== "bound-first" && sizing !== "bound") throw new RangeError(`layoutText: sizing is "exact", "bound-first" or "bound", not ${String(sizing)}.`);
  const charset = sizing === "exact" ? undefined : options.charset;
  const { justify, hyphenate } = options;
  const direction = options.direction ?? "auto";
  if (direction !== "auto" && direction !== "ltr" && direction !== "rtl") throw new RangeError(`layoutText: direction is "ltr", "rtl" or "auto", not ${String(direction)}.`);
  if (justify !== undefined && !(Number.isFinite(justify.stretch) && justify.stretch >= 0 && Number.isFinite(justify.shrink) && justify.shrink >= 0 && justify.shrink <= 1)) {
    throw new RangeError(`layoutText: justify has a finite stretch of 0 or more and a shrink from 0 to 1, not ${String(justify.stretch)} and ${String(justify.shrink)}.`);
  }
  if (sizing !== "exact" && charset === undefined) throw new RangeError(`layoutText: sizing "${sizing}" needs a charset from createTextCharset.`);
  let truncated = false;

  let source = text;
  if (options.maxChars !== undefined) {
    const clusters = graphemes(source);
    if (clusters.length > options.maxChars) {
      const room = Math.max(0, options.maxChars - graphemes(ellipsis).length);
      source = clusters.slice(0, room).join("") + ellipsis;
      truncated = true;
    }
  }

  const words = wordsOf(source);
  const reorders = canReorder(source, direction);
  /** This function gives the field `bidi` of a layout with these lines, or no field for a text that keeps its logical order. */
  const bidiOf = (lines: readonly AddedLine[]): { bidi?: TextBidi } => (reorders ? { bidi: orderLines(joinWords(words), lines, direction) } : {});
  const maxWidth = options.maxWidth ?? (options.wrapWidth === undefined ? Infinity : options.wrapWidth + padding);
  const oneLine = (natural: number, bounded: boolean): TextLayout => {
    const one = joinWords(words);
    const px = natural / TEXT_UNITS;
    const box = Math.min(maxWidth, Math.max(options.minWidth ?? 0, px + padding));
    const layout: TextLayout = { lines: [one], widths: [px], lineCount: 1, width: box, height: lineHeight, truncated, ...bidiOf([{ text: one, added: 0, hyphen: false }]) };
    return bounded ? { ...layout, bounded } : layout;
  };

  // The raw text, not its words: the check sees a tab or a line break before they collapse.
  const unit = charset?.covers(source) === true ? charset.unit(font, measurer) : undefined;
  if (sizing === "bound-first" && unit !== undefined) {
    const natural = words.reduce((s, w) => s + w.text.length, spacesOf(words)) * unit;
    if (options.wrapWidth === undefined || natural / TEXT_UNITS + padding <= maxWidth) return oneLine(natural, true);
  }
  const bound = sizing === "bound" ? unit : undefined;
  const space = advanceOf(" ", font, measurer, bound);
  const width = (w: Word): number => w.parts.reduce((s, p) => s + advanceOf(p, font, measurer, bound), 0);
  // The memo of `wordsOf` is for labels. The cut measures parts of a line, so it does not write them to the memo.
  const lineUnits = (line: string): number => {
    const ws = splitWords(line);
    return ws.reduce((s, w) => s + width(w), 0) + space * spacesOf(ws);
  };
  const widths = words.map(width);
  const natural = widths.reduce((s, w) => s + w, 0) + space * spacesOf(words);

  const fits = natural / TEXT_UNITS + padding <= maxWidth;
  if (options.wrapWidth === undefined || fits) return oneLine(natural, bound !== undefined);

  const limit = Math.round(options.wrapWidth * TEXT_UNITS);
  // The items of the breaker: a box for each word, and glue between two words. The glue is one space after a spaced word, else it has no width.
  const items: Item[] = [];
  /** This function puts a word that is wider than a line on new lines, with a break between grapheme clusters. Each forced penalty ends a line. */
  const split = (word: Word): void => {
    if (items.length > 0) items.push(FORCED);
    let cur: { text: string; width: number } | undefined;
    for (const g of graphemes(word.text)) {
      const w = advanceOf(g, font, measurer, bound);
      if (cur !== undefined && cur.width + w > limit) {
        items.push(boxOf(cur), FORCED);
        cur = undefined;
      }
      if (cur === undefined) cur = { text: g, width: w };
      else {
        cur.text += g;
        cur.width += w;
      }
    }
    if (cur !== undefined) items.push(boxOf(cur));
  };
  const gap: Glue = justify === undefined ? { type: "glue", text: " ", width: space } : { type: "glue", text: " ", width: space, stretch: space * justify.stretch, shrink: space * justify.shrink };
  const hyphen: Penalty | undefined = hyphenate === undefined ? undefined : { type: "penalty", text: "-", width: advanceOf("-", font, measurer, bound), cost: HYPHEN_COST, flagged: true };
  /**
   * This function puts the parts of a word between its hyphen places, with a hyphen penalty between two parts. A word with no place stays one box.
   * The last part gets the width of the word minus the earlier parts. Thus the parts have the width of the whole word, also with kerning.
   */
  const hyphenated = (word: Word, w: number): void => {
    const places = hyphen === undefined ? [] : hyphenPlaces(word.text, hyphenate!);
    if (places.length === 0) {
      items.push({ type: "box", text: word.text, width: w });
      return;
    }
    let start = 0;
    let rest = w;
    for (const end of [...places, word.text.length]) {
      if (start > 0) items.push(hyphen!);
      const part = word.text.slice(start, end);
      const units = end === word.text.length ? rest : advanceOf(part, font, measurer, bound);
      items.push({ type: "box", text: part, width: units });
      rest -= units;
      start = end;
    }
  };
  words.forEach((word, i) => {
    const w = widths[i]!;
    if (w > limit && !keep) split(word);
    else {
      if (items.length > 0) items.push(words[i - 1]!.spaced ? gap : NO_GAP);
      hyphenated(word, w);
    }
  });
  const paragraph = { items };
  const broken = linesOf(paragraph, breaker.breaks(paragraph, limit));
  const lines: Line[] = broken.map((l) => {
    // A line that ends at a hyphen penalty has a hyphen that is not in the source.
    const end = items[l.end];
    const added = end?.type === "penalty" ? end.text.length : 0;
    return { text: l.text, units: l.width, added, hyphen: added > 0 };
  });
  const ratios = justify === undefined ? undefined : adjustmentRatios(paragraph, broken, limit);
  if (lines.length === 0) {
    lines.push({ text: "", units: 0, added: 0, hyphen: false });
    ratios?.push(0);
  }

  const maxLines = options.maxLines ?? Infinity;
  if (lines.length > maxLines) {
    lines.length = Math.max(1, maxLines);
    const last = lines[lines.length - 1]!;
    const tail = measurer.advance(ellipsis, font);
    // The end offset of each count of clusters in the text of the line.
    const ends = [0];
    for (const cluster of graphemes(last.text)) ends.push(ends[ends.length - 1]! + cluster.length);
    const count = ends.length - 1;
    const drop = clustersToDrop(count, (n) => lineUnits(last.text.slice(0, ends[n]!)) + tail <= limit);
    const kept = last.text.slice(0, ends[count - drop]!).replace(/\s+$/u, "");
    // The kept text can hold the hyphen of the line. It then goes with the ellipsis, because it is not in the source.
    last.added = ellipsis.length + Math.max(0, kept.length - (last.text.length - last.added));
    last.hyphen = false;
    last.text = kept + ellipsis;
    last.units = lineUnits(kept) + tail;
    truncated = true;
    // The cut line is the last line, so it does not stretch. The cut makes it fit, so it does not shrink.
    if (ratios !== undefined) {
      ratios.length = lines.length;
      ratios[lines.length - 1] = 0;
    }
  }

  const layout: TextLayout = {
    lines: lines.map((l) => l.text),
    widths: lines.map((l) => l.units / TEXT_UNITS),
    lineCount: lines.length,
    width: options.wrapWidth + padding,
    height: lines.length * lineHeight,
    wrapWidth: options.wrapWidth,
    truncated,
    ...(ratios === undefined ? {} : { ratios }),
    ...bidiOf(lines),
  };
  return bound === undefined ? layout : { ...layout, bounded: true };
}
