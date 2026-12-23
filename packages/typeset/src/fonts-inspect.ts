/**
 * The subpath `./fonts/inspect`: the parts of the font model that a tool uses to examine a width. They give the glyphs, the
 * shaping words, the Indic syllables and the segments of a canvas. They also give the default features, the budget of the
 * substitutions and the tables of a font file.
 */
export { glyphAdvances, shapingWords } from "./fonts/font.ts";
export { indicSyllables, type IndicSyllableType } from "./fonts/indic.ts";
export { canvasSegments, canvasWords } from "./fonts/words.ts";
export { defaultFeatures, shapingBudget, type ShapingBudget } from "./fonts/substitution.ts";
export { readTables } from "./fonts/sfnt.ts";
