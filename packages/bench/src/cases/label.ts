import { generateSample } from "@typeset/corpus";
import { createMeasurer, createTextLayoutCache, layoutText, type TextLayoutOptions, type TextMeasurer } from "@mark1russell7/typeset/label";
import { defineCase, type BenchCase, type CaseModule } from "../case.ts";

/** This function gives 1000 short labels of the corpus: the samples 0 to 999 of the class `word`. */
const labels = (): string[] => Array.from({ length: 1000 }, (_, index) => generateSample(1, "latin", "word", index).text);

/** The count of the labels of `label.first`. It is more than the 4096 texts whose words the layout keeps, so each run splits each label again. */
const newLabels = 5000;

/** This function gives a measurer with 8 px for each code point. The advance costs almost nothing, so a case times the layout. */
const measurerOf = (): TextMeasurer => createMeasurer((text) => 8 * [...text].length);

/** The options of a label in a node of a diagram. */
const optionsOf = (measurer: TextMeasurer): TextLayoutOptions => ({ font: "12px sans-serif", measurer, lineHeight: 16, wrapWidth: 160, maxLines: 3 });

/** This function gives the sum of the heights of the layouts of `texts`. */
const heightOf = (texts: readonly string[], layout: (text: string) => { readonly height: number }): number => texts.reduce((sum, text) => sum + layout(text).height, 0);

/** This function gives a case that lays out a paragraph of Latin text at 480 px with `breaker`. Its measurer is warm. */
function paragraphCase(breaker: "greedy" | "total-fit" | "balanced"): BenchCase {
  return defineCase({
    setup: () => {
      const options: TextLayoutOptions = { ...optionsOf(measurerOf()), wrapWidth: 480, maxLines: Number.POSITIVE_INFINITY, breaker };
      return { options, text: generateSample(1, "latin", "paragraph", 0).text };
    },
    run: (state) => layoutText(state.text, state.options).height,
  });
}

/** The cases of the layout of `@mark1russell7/typeset/label`. */
export const cases: CaseModule = {
  /** The first layout of 5000 different labels: the words, the segments and the widths of each label are new in each run. */
  "label.first": defineCase({
    setup: () => {
      const words = labels();
      return { labels: Array.from({ length: newLabels }, (_, index) => `${words[index % words.length]!} ${index}`) };
    },
    run: (state) => {
      const options = optionsOf(measurerOf());
      return heightOf(state.labels, (text) => layoutText(text, options));
    },
  }),
  /** The next layout of 1000 labels: the layout has the words of each label, and the measurer has each width. */
  "label.warm": defineCase({
    setup: () => ({ labels: labels(), options: optionsOf(measurerOf()) }),
    run: (state) => heightOf(state.labels, (text) => layoutText(text, state.options)),
  }),
  /** The same labels from the cache of layouts. */
  "label.cached": defineCase({
    setup: () => ({ labels: labels(), options: optionsOf(measurerOf()), cache: createTextLayoutCache() }),
    run: (state) => heightOf(state.labels, (text) => state.cache.layout(text, state.options)),
  }),
  "label.greedy": paragraphCase("greedy"),
  "label.total-fit": paragraphCase("total-fit"),
  "label.balanced": paragraphCase("balanced"),
};
