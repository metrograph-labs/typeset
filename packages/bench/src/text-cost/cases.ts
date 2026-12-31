import { createMeasurer, layoutText, type TextLayoutOptions } from "@mark1russell7/typeset/label";
import { Text } from "@mark1russell7/typeset/text";
import { generateSample } from "@typeset/corpus";
import { defineCase, type BenchCase, type CaseModule } from "../case.ts";

/** The count of the short texts of one page. */
export const pageLabels = 2000;

/** The width function of the labels: 8 px for each code unit. It costs almost nothing, so a case times the text and its layout. */
const widthOf = (text: string): number => 8 * text.length;

/**
 * This function gives a case that draws the 2,000 labels of a page. The case reads the string and the width of each label,
 * and the layout gets the string. The layout has the words of each label, as in the next draw of a page.
 */
function drawCase(read: (label: string) => { readonly text: string; readonly width: number }): BenchCase {
  return defineCase({
    setup: () => {
      const options: TextLayoutOptions = { font: "12px sans-serif", measurer: createMeasurer(widthOf), lineHeight: 16, wrapWidth: 160, maxLines: 3 };
      return { labels: Array.from({ length: pageLabels }, (_, index) => generateSample(1, "latin", "word", index).text), options };
    },
    run: (state) =>
      state.labels.reduce((sum, label) => {
        const { text, width } = read(label);
        return sum + width + layoutText(text, state.options).height;
      }, 0),
  });
}

/** The arms of the gate of the text cost. Each arm gives the same number. */
export const cases: CaseModule = {
  /** Each label is a plain string. */
  "text.strings": drawCase((label) => ({ text: label, width: widthOf(label) })),
  /** Each label is a `Text`. */
  "text.texts": drawCase((label) => {
    const text = Text.from(label, widthOf);
    return { text: text.toString(), width: text.width };
  }),
  /** Each label is a `Text` that makes its tree. This arm has the fault that the gate must see. */
  "text.trees": drawCase((label) => {
    const text = Text.from(label, widthOf);
    text.chunks();
    return { text: text.toString(), width: text.width };
  }),
};
