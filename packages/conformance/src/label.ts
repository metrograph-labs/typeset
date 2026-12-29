/** This module scores the layout of `@mark1russell7/typeset/label` with `LineBreakTest.txt` and `BidiCharacterTest.txt` of Unicode. */
import { bidiClass } from "@mark1russell7/typeset/bidi";
import { createMeasurer, layoutText, type TextDirection } from "@mark1russell7/typeset/label";
import { directionName, eachCharacterTest, type BidiFailure, type BidiScore } from "./bidi.ts";
import type { BreakTest } from "./parse.ts";

/** Each code unit has a width of 10 px, so each word is wider than the line and each break place ends a line. */
const measurer = createMeasurer((text) => text.length * 10);

/** This function gives the layout of a text with no wrap, or with a line that is narrower than each word. */
const layoutOf = (text: string, options: { readonly direction?: TextDirection; readonly wrapWidth?: number } = {}): ReturnType<typeof layoutText> =>
  layoutText(text, { font: "10px test", measurer, lineHeight: 1, ...options });

/** The white space that collapses in a layout. */
const collapse = /[ \t\n\v\f\r\u0085\u2028\u2029]+/gu;

/**
 * This function gives the lines of a test when each break of the file ends a line. The text between two breaks loses the white
 * space at its two ends. White space in it collapses to one space.
 */
export function expectedLines(test: BreakTest): readonly string[] {
  return test.breaks
    .map((end, index) => test.text.slice(test.breaks[index - 1] ?? 0, end).replace(collapse, " "))
    .map((line) => line.replace(/^ | $/gu, ""))
    .filter((line) => line !== "");
}

/** This function gives the lines of a layout that puts each word on its own line. */
export function narrowLines(text: string): readonly string[] {
  return layoutOf(text, { wrapWidth: 0.001 }).lines.filter((line) => line !== "");
}

/** This function scores the lines of a layout with the tests of `LineBreakTest.txt`. */
export function scoreLabelLines(tests: readonly BreakTest[], linesOf: (text: string) => readonly string[] = narrowLines): BidiScore {
  const failures: BidiFailure[] = [];
  for (const test of tests) {
    const expected = JSON.stringify(expectedLines(test));
    const actual = JSON.stringify(linesOf(test.text));
    if (actual !== expected) failures.push({ line: test.line, input: test.source, expected, actual });
  }
  return { tests: tests.length, passed: tests.length - failures.length, failures };
}

/** The visual order of a layout of one line, in the form of the test file. */
export interface LabelOrder {
  /** The text of the line. White space that collapses changes it. */
  readonly text: string;
  readonly levels: string;
  readonly order: string;
  readonly paragraph: number;
}

/**
 * This function gives the visual order of a text on one line. A layout with no field `bidi` has the logical order and the level 0.
 * Such a text can have a character of the class `BN`, which the rule X9 removes, so that character has no level and no place.
 */
export function labelOrder(text: string, direction: TextDirection): LabelOrder {
  const layout = layoutOf(text, { direction });
  const line = layout.lines[0] ?? "";
  const bidi = layout.bidi;
  if (bidi === undefined) {
    const removed = [...line].map((point) => bidiClass(point.codePointAt(0)!) === "BN");
    return { text: line, levels: removed.map((gone) => (gone ? "x" : 0)).join(" "), order: removed.flatMap((gone, index) => (gone ? [] : [index])).join(" "), paragraph: 0 };
  }
  const own = bidi.lines[0]!;
  return { text: line, levels: own.levels.map((level) => (level < 0 ? "x" : level)).join(" "), order: own.order.join(" "), paragraph: bidi.direction === "rtl" ? 1 : 0 };
}

/**
 * This function scores the visual order of a layout with the tests of `BidiCharacterTest.txt`. The count of tests is the count of the
 * lines that keep their white space. White space that collapses changes the text, so the file has no answer for the other lines.
 */
export function scoreLabelOrder(file: string, orderOf: (text: string, direction: TextDirection) => LabelOrder = labelOrder): BidiScore {
  const failures: BidiFailure[] = [];
  let tests = 0;
  eachCharacterTest(file, (test) => {
    const text = test.input.split(" ").map((token) => String.fromCodePoint(Number.parseInt(token, 16))).join("");
    const result = orderOf(text, directionName(test.direction));
    if (result.text !== text) return;
    tests++;
    const expected = `${test.paragraph};${test.levels};${test.order}`;
    const actual = `${result.paragraph};${result.levels};${result.order}`;
    if (actual !== expected) failures.push({ line: test.line, input: test.input, expected, actual });
  });
  return { tests, passed: tests - failures.length, failures };
}
