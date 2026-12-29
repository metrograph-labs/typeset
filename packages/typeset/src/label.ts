/**
 * The subpath `./label`: the layout of a label. It measures a text, breaks it into lines and gives its box. The host gives the
 * advance function: `canvasAdvance` in a browser, or `fontAdvance` of the subpath `./measurer` from the font files.
 */
export type { AdvanceFn } from "./measurer/advance.ts";
export { createTextLayoutCache, type TextLayoutCache, type TextLayoutCacheOptions, type TextLayoutCacheStats } from "./label/cache.ts";
export { createTextCharset, DIGITS, PRINTABLE_ASCII, type TextCharset, type TextCharsetOptions } from "./label/charset.ts";
export { layoutText, type TextJustify, type TextLayout, type TextLayoutOptions, type TextSizing } from "./label/layout.ts";
export { canvasAdvance, createMeasurer, fontKey, TEXT_UNITS, type CanvasTextContext, type MeasurerOptions, type MeasurerStats, type TextMeasurer } from "./label/measurer.ts";
export type { TextBidi, TextDirection, TextLineOrder } from "./label/order.ts";
