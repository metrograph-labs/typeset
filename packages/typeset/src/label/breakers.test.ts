import { describe, expect, it } from "vitest";
import { fnv1a32 } from "@mark1russell7/rigor-generators";
import { mean, median } from "@mark1russell7/rigor-statistics";
import { generateSample, type LengthClass, type ScriptId } from "@typeset/corpus";
import { raggedness } from "../breaking.ts";
import { codePointPx } from "../breaking/report.ts";
import { hyphenate as hyphenateEnUs } from "../hyphen/en-us.ts";
import { createMeasurer, createTextLayoutCache, layoutText, TEXT_UNITS, type TextLayout, type TextLayoutOptions } from "../label.ts";

const WIDTHS = [120, 240, 480];

const SCRIPTS: readonly ScriptId[] = ["latin", "latin-extended", "greek", "cyrillic"];
const CLASSES: readonly LengthClass[] = ["paragraph", "page"];
const TEXTS = SCRIPTS.flatMap((script) => CLASSES.flatMap((lengthClass) => Array.from({ length: 20 }, (_, i) => generateSample(1, script, lengthClass, i).text)));
const FONT = "16px report";

/** This function gives the raggedness of the lines of a layout. */
const raggednessOf = (layout: TextLayout): number => raggedness(layout.widths.map((width, i) => ({ text: layout.lines[i]!, width, start: 0, end: 0 })), layout.wrapWidth!);

describe("layoutText with each breaker", () => {
  it("has the corpus of the typeset report: 4 scripts, 2 length classes and 20 texts of each", () => {
    expect(TEXTS).toHaveLength(160);
    expect(new Set(TEXTS).size).toBe(160);
    expect(TEXTS.every((t) => t.length >= 200)).toBe(true);
    // The fingerprint of the 160 texts. A change of the corpus changes the counts of the tests below.
    expect(fnv1a32(TEXTS.join("")).toString(16)).toBe("d9facf2a");
  });

  it("keeps the greedy line count with balanced, and total fit is not more ragged than greedy on 95% of the cases (specificBreakerOption)", () => {
    const measurer = createMeasurer(codePointPx);
    let cases = 0;
    let sameCount = 0;
    let notWorse = 0;
    let longCases = 0;
    let longNotWorse = 0;
    for (const text of TEXTS) {
      for (const wrapWidth of WIDTHS) {
        const at = (breaker: NonNullable<TextLayoutOptions["breaker"]>) => layoutText(text, { font: FONT, measurer, lineHeight: 20, wrapWidth, breaker });
        const greedy = at("greedy");
        const balanced = at("balanced");
        const totalFit = at("total-fit");
        cases++;
        if (balanced.lineCount === greedy.lineCount) sameCount++;
        const better = raggednessOf(totalFit) <= raggednessOf(greedy);
        if (better) notWorse++;
        if (greedy.lineCount >= 3) {
          longCases++;
          if (better) longNotWorse++;
        }
        for (const layout of [balanced, totalFit]) {
          expect(layout.lines.join("").replace(/ /g, "")).toBe(greedy.lines.join("").replace(/ /g, ""));
          expect(layout.width).toBe(greedy.width);
        }
      }
    }
    console.log(`specificBreakerOption: balanced same count ${sameCount}/${cases}, total fit not worse ${notWorse}/${cases} (${(notWorse / cases).toFixed(4)}), with 3 lines or more ${longNotWorse}/${longCases} (${(longNotWorse / longCases).toFixed(4)})`);
    expect(cases).toBe(480);
    expect(sameCount).toBe(cases);
    expect(notWorse / cases).toBeGreaterThanOrEqual(0.95);
  }, 60_000);

  it("keeps the forced breaks of wordBreak anywhere with each breaker, so no line is wider than the wrap width", () => {
    const measurer = createMeasurer(codePointPx);
    for (const breaker of ["greedy", "total-fit", "balanced"] as const) {
      for (const text of TEXTS.slice(0, 40)) {
        const layout = layoutText(text, { font: FONT, measurer, lineHeight: 20, wrapWidth: 60, wordBreak: "anywhere", breaker });
        expect(Math.max(...layout.widths)).toBeLessThanOrEqual(Math.round(60 * TEXT_UNITS) / TEXT_UNITS);
        expect(layout.lines.join("").replace(/ /g, "")).toBe(text.replace(/\s+/g, ""));
      }
    }
  });

  it("refuses an unknown breaker", () => {
    const measurer = createMeasurer(codePointPx);
    const bad = (breaker: string) => () => layoutText("a b", { font: FONT, measurer, lineHeight: 20, wrapWidth: 60, breaker: breaker as "greedy" });
    expect(bad("first-fit")).toThrow(RangeError);
    expect(bad("constructor")).toThrow(RangeError);
  });
});

describe("layoutText with justify and hyphenate", () => {
  const JUSTIFY = { stretch: 0.5, shrink: 1 / 3 };
  const PARAGRAPHS = TEXTS.filter((_, i) => Math.floor(i / 20) % 2 === 0);
  const ENGLISH = "Hyphenation gives the breaker of a justified paragraph more places to choose from, so international typographers accept occasional hyphens in exchange for regular spacing.";

  it("gives no field ratios without justify, and a ratio for each line with it", () => {
    const measurer = createMeasurer(codePointPx);
    for (const text of PARAGRAPHS.slice(0, 20)) {
      expect(layoutText(text, { font: FONT, measurer, lineHeight: 20, wrapWidth: 240, breaker: "total-fit" })).not.toHaveProperty("ratios");
      const layout = layoutText(text, { font: FONT, measurer, lineHeight: 20, wrapWidth: 240, breaker: "total-fit", justify: JUSTIFY });
      expect(layout.ratios).toHaveLength(layout.lineCount);
      expect(layout.ratios!.at(-1)).toBeLessThanOrEqual(0);
    }
  });

  // The first measure (2026-11-09, typeset 0.5.0): at 480 px, total fit gives 11 of the 80 paragraphs a worst ratio of at most 1, and greedy gives 2.
  // The mean worst ratio is 1.94 for total fit and 3.50 for greedy. At 240 px, the median is 10.28 against 16.71. The words of the corpus have up to 14 letters with no hyphen.
  it("gives the corpus paragraphs a lower worst ratio with total-fit than with greedy, and a worst ratio of at most 1 for 11 of 80 at 480 px", () => {
    const measurer = createMeasurer(codePointPx);
    const worst = (wrapWidth: number, breaker: "greedy" | "total-fit"): number[] =>
      PARAGRAPHS.map((text) => Math.max(...layoutText(text, { font: FONT, measurer, lineHeight: 20, wrapWidth, breaker, justify: JUSTIFY }).ratios!.map(Math.abs)));
    const [fit, greedy] = [worst(480, "total-fit"), worst(480, "greedy")];
    expect(mean(fit)).toBeLessThan(mean(greedy));
    expect([fit.filter((r) => r <= 1).length, greedy.filter((r) => r <= 1).length]).toEqual([11, 2]);
    expect(median(worst(240, "total-fit"))).toBeLessThan(median(worst(240, "greedy")));
  });

  it("ends a line with a hyphen at a place of the en-us patterns, and keeps the letters of the text", () => {
    const measurer = createMeasurer(codePointPx);
    const words = new Set(ENGLISH.split(" "));
    const layout = layoutText(ENGLISH, { font: FONT, measurer, lineHeight: 20, wrapWidth: 150, breaker: "total-fit", justify: JUSTIFY, hyphenate: hyphenateEnUs });
    const hyphenated = layout.lines.slice(0, -1).filter((line) => line.endsWith("-"));
    expect(hyphenated.length).toBeGreaterThan(0);
    for (const line of hyphenated) {
      const head = line.slice(line.lastIndexOf(" ") + 1, -1);
      const next = layout.lines[layout.lines.indexOf(line) + 1]!.split(" ")[0]!;
      const word = head + next;
      expect(words.has(word) || words.has(word.replace(/[,.]$/u, "")) || [...words].some((w) => w.startsWith(word)), word).toBe(true);
      expect(hyphenateEnUs(word.replace(/[^\p{L}]+$/u, ""))).toContain(head.length);
    }
    expect(layout.lines.map((line) => line.replace(/-$/u, "")).join(" ").replace(/\s+/gu, "")).toBe(ENGLISH.replace(/\s+/gu, ""));
  });

  it("gives the same layout with a hook that finds no place as with no hook", () => {
    const measurer = createMeasurer(codePointPx);
    for (const text of PARAGRAPHS.slice(0, 20)) {
      const options = { font: FONT, measurer, lineHeight: 20, wrapWidth: 240 } as const;
      expect(layoutText(text, { ...options, hyphenate: () => [] })).toEqual(layoutText(text, options));
    }
  });

  it("keeps the width of each word with a kerning measurer when the hook gives a place in each word", () => {
    // A string of n code points has 7n + 2 px, so two pieces of a word are wider than the word.
    const kerned = (text: string): number => 7 * [...text].length + 2;
    const text = "aaaa bbbb cccc dddd eeee";
    const hook = (): readonly number[] => [2];
    for (const breaker of ["greedy", "total-fit"] as const) {
      const measurer = createMeasurer(kerned);
      const wrapWidth = layoutText("aaaa bbbb", { font: FONT, measurer, lineHeight: 20 }).widths[0]!;
      const options = { font: FONT, measurer, lineHeight: 20, wrapWidth, breaker } as const;
      const plain = layoutText(text, options);
      expect(plain.lines, breaker).toEqual(["aaaa bbbb", "cccc dddd", "eeee"]);
      expect(layoutText(text, { ...options, hyphenate: hook }), breaker).toEqual(plain);
    }
  });

  it("gives one line and one negative ratio to a text that fits only when its spaces shrink", () => {
    const measurer = createMeasurer((text: string) => 8 * [...text].length);
    const options = { font: FONT, measurer, lineHeight: 20, breaker: "total-fit", justify: JUSTIFY } as const;
    // The text has 72 px. At 70 px, its one space of 8 px shrinks by 2 px of the 8/3 px that it can give.
    const shrunk = layoutText("aaaa bbbb", { ...options, wrapWidth: 70 });
    expect(shrunk.lines).toEqual(["aaaa bbbb"]);
    expect(shrunk.ratios).toHaveLength(1);
    expect(shrunk.ratios![0]).toBeCloseTo(-0.75);
    expect(layoutText("aaaa bbbb", { ...options, wrapWidth: 80 })).not.toHaveProperty("ratios");
  });

  it("keeps only the hook places between two grapheme clusters", () => {
    const measurer = createMeasurer(codePointPx);
    // The offset 3 of the first word is inside the surrogate pair of the emoji. The offset 1 of the second word is before a combining mark.
    const text = "ab\u{1F600}cd ééé";
    const hook = (word: string): readonly number[] => (word.startsWith("ab") ? [3] : [1]);
    const options = { font: FONT, measurer, lineHeight: 20, wrapWidth: 30, breaker: "total-fit" } as const;
    expect(layoutText(text, { ...options, hyphenate: hook })).toEqual(layoutText(text, options));
    const layout = layoutText(text, { ...options, hyphenate: () => [2, 4] });
    expect(layout.lines.join("").replace(/-/gu, "").replace(/\s+/gu, "")).toBe(text.replace(/\s+/gu, ""));
  });

  it("refuses a justify with a negative stretch or a shrink above 1", () => {
    const measurer = createMeasurer(codePointPx);
    const bad = (justify: { stretch: number; shrink: number }) => () => layoutText("a b", { font: FONT, measurer, lineHeight: 20, wrapWidth: 60, justify });
    expect(bad({ stretch: -1, shrink: 0 })).toThrow(RangeError);
    expect(bad({ stretch: 0.5, shrink: 1.5 })).toThrow(RangeError);
    expect(bad({ stretch: Number.NaN, shrink: 0 })).toThrow(RangeError);
  });

  it("keeps the key of a cache entry when the caller changes its justify object after the call", () => {
    const cache = createTextLayoutCache();
    const measurer = createMeasurer(codePointPx);
    const justify = { stretch: 0.5, shrink: 1 / 3 };
    const text = PARAGRAPHS[0]!;
    const first = cache.layout(text, { font: FONT, measurer, lineHeight: 20, wrapWidth: 240, breaker: "total-fit", justify });
    justify.stretch = 1;
    const second = cache.layout(text, { font: FONT, measurer, lineHeight: 20, wrapWidth: 240, breaker: "total-fit", justify });
    expect(second).not.toBe(first);
    expect(second.ratios).toEqual(layoutText(text, { font: FONT, measurer, lineHeight: 20, wrapWidth: 240, breaker: "total-fit", justify }).ratios);
    expect(Object.isFrozen(first.ratios)).toBe(true);
  });
});
