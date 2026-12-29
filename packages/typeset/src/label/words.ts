/**
 * The words of a label: the text from one break place of UAX #14 to the next, and the gaps between them.
 */
import { lineBreaks, wordBreaksOf } from "../segmentation.ts";

/**
 * A word of a text: the text from one break place of UAX #14 to the next, with no white space at its end.
 * Its parts are its word segments (UAX #29), which the measurer measures and caches one by one.
 */
export interface Word {
  readonly text: string;
  readonly parts: readonly string[];
  /** This value is `true` when white space follows the word in the text. Then one space comes after the word. Else the gap has no width. */
  readonly spaced: boolean;
}

/**
 * A run of the white space that collapses: the white space of CSS (space, tab, line feed, form feed, carriage return) and the other mandatory breaks of UAX #14.
 * A no-break space or an ideographic space stays in its word, as in CSS.
 */
const SPACES = /[ \t\n\v\f\r\u0085\u2028\u2029]+/gu;

/** The white space of `SPACES` at the end of a text. */
const TRAILING_SPACE = /[ \t\n\v\f\r\u0085\u2028\u2029]+$/u;

/** The largest count of texts in the memo of `wordsOf`. A page often asks for the same labels many times. */
const WORDS_MEMO = 4096;
const wordsMemo = /* @__PURE__ */ new Map<string, readonly Word[]>();

/**
 * This function splits the text into words at the break places of UAX #14 (`lineBreaks`).
 * Each word holds its word segments, so words that share segments share the cache.
 */
export function wordsOf(text: string): readonly Word[] {
  const known = wordsMemo.get(text);
  if (known !== undefined) return known;
  const words = splitWords(text);
  // The memo forgets its oldest text when it is full.
  if (wordsMemo.size >= WORDS_MEMO) wordsMemo.delete(wordsMemo.keys().next().value!);
  wordsMemo.set(text, words);
  return words;
}

/**
 * This function gives the words of `wordsOf` with no memo.
 * A break place of UAX #14 comes after a run of white space, so the white space of a piece is at its end. That white space goes, and the word records it.
 * White space inside a piece, for example before a closing bracket, collapses to one space, as `white-space: normal` in CSS.
 * A mandatory break inside the text, for example at a line feed, is white space as in CSS. Only the end of the text ends the last line.
 */
export function splitWords(text: string): Word[] {
  const words: { text: string; spaced: boolean }[] = [];
  let start = 0;
  for (const place of lineBreaks(text)) {
    const piece = text.slice(start, place.offset);
    start = place.offset;
    const body = piece.replace(TRAILING_SPACE, "").replace(SPACES, " ");
    // Only white space at the end of the piece is a gap after the word. White space inside the piece collapses and stays in the word.
    const spaced = TRAILING_SPACE.test(piece);
    // White space at the start of a piece, for example after a line feed, is the gap after the word before it. A piece of only white space adds no word.
    const word = body.startsWith(" ") ? body.slice(1) : body;
    if (word.length < body.length || body === "") {
      const last = words[words.length - 1];
      if (last !== undefined) last.spaced = true;
    }
    if (word === "") continue;
    words.push({ text: word, spaced });
  }
  // One call of `wordBreaksOf` gives the segments of all the words of the text.
  const ends = wordBreaksOf(words.map((w) => w.text));
  return words.map((w, i) => ({ text: w.text, parts: ends[i]!.map((end, k) => w.text.slice(k === 0 ? 0 : ends[i]![k - 1]!, end)), spaced: w.spaced }));
}

/** This function gives the count of the gaps of one space between the words: one after each spaced word but the last. */
export function spacesOf(words: readonly Word[]): number {
  let count = 0;
  for (let i = 0; i < words.length - 1; i++) if (words[i]!.spaced) count++;
  return count;
}

/** This function joins the words with their gaps: one space after a spaced word, and nothing after another word. */
export function joinWords(words: readonly Word[]): string {
  return words.map((w, i) => (i < words.length - 1 && w.spaced ? `${w.text} ` : w.text)).join("");
}
