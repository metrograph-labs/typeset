# @mark1russell7/typeset

This package measures text and breaks it into lines. Each area has its own subpath.

| Subpath | What it has |
| --- | --- |
| `@mark1russell7/typeset/breaking` | The paragraph model of boxes, glue and penalties, and the greedy, total fit and balanced line breakers. |
| `@mark1russell7/typeset/fonts` | The font model: it reads a font file and gives the width of a text as a browser engine gives it. |
| `@mark1russell7/typeset/hyphen` | `hyphenator`: the matcher of Liang, with no language data. |
| `@mark1russell7/typeset/hyphen/en-us`, `/de`, `/fr` | The hyphen patterns of one language, for the hook `hyphenate`. |
| `@mark1russell7/typeset/label` | `layoutText`: the lines, the widths and the box of a label, with a measurer and two caches. |
| `@mark1russell7/typeset/measurer` | `fontAdvance`: the advance function of a layout engine, from the font files of the host. |
| `@mark1russell7/typeset/structure` | The type `Text` as a type library: its domain, its codec, its join, its order, its length and its width. |
| `@mark1russell7/typeset/text` | The `Text` rope: a text with its width, and edits that measure only the changed parts. |
| `@mark1russell7/typeset/web-fonts` | The wait of a page for its web fonts, before it measures a text. |

## Line breaking

```ts
import { greedy, knuthPlass, linesOf, paragraphOf } from "@mark1russell7/typeset/breaking";

const widthOf = (text: string): number => 8 * [...text].length;
const paragraph = paragraphOf("The quick brown fox jumps over the lazy dog", { widthOf });
const lines = linesOf(paragraph, knuthPlass.breaks(paragraph, 120));
```

- Each breaker takes any width function. The function gives the width of a run of text in any unit.
- `greedy` fills each line as a browser does. `knuthPlass` chooses the breaks with the least sum of demerits. `balanced` keeps the greedy line count with more equal lines.
- The option `hyphenate` gives the offsets of the hyphen breaks of a word. A language subpath gives a function for this option.
- The options `stretch` and `shrink` make a justified paragraph. Total fit then uses the adjustment ratio of Knuth and Plass.
- `worstRatio` measures the justified edge. `docs/BREAKING.md` in the repository defines it.

```ts
import { knuthPlass, linesOf, paragraphOf, worstRatio } from "@mark1russell7/typeset/breaking";
import { hyphenate } from "@mark1russell7/typeset/hyphen/en-us";

const paragraph = paragraphOf("The quick brown fox jumps over the lazy dog", { widthOf, hyphenate, stretch: 4, shrink: 2.5 });
const lines = linesOf(paragraph, knuthPlass.breaks(paragraph, 120));
const edge = worstRatio(paragraph, lines, 120);
```

### The sizes and the licenses of the language sets

Each set is on its own subpath, so an application pays only for the sets that it imports. The bytes are for one bundled set with the matcher, minified, at gzip level 9.

| Subpath | Gzip bytes | Source file of `tex-hyphen` | License |
| --- | --- | --- | --- |
| `./hyphen/en-us` | 18202 | `hyph-en-us.tex` | The all-permissive notice of Gerard D.C. Kuiken |
| `./hyphen/de` | 123851 | `hyph-de-1996.tex` | MIT |
| `./hyphen/fr` | 5655 | `hyph-fr.tex` | MIT |
| `./hyphen/es` | 15349 | `hyph-es.tex` | MIT |

The set of `fr` also has 18 exceptions. They correct the defects of the TeX patterns against the reference list Lexique 3.83.

The license of a pattern file applies to its data. The header of each file stays at the top of its module and in a bundle. `docs/HYPHENATION.md` in the repository has the sources and the results.

## The Text rope

```ts
import { Text } from "@mark1russell7/typeset/text";

const widthOf = (text: string): number => 8 * [...text].length;
const text = Text.from("The quick brown fox", widthOf);
const edited = text.insert(4, "very ").remove(0, 4);
console.log(edited.toString(), edited.width);
```

- Each edit gives a new rope. The old rope does not change, and the two share the parts that the edit does not touch.
- An edit uses the width function of the order of `log n` times, on the changed leaves and on short windows.
- The rope keeps the widths of short windows, so an edit measures only the windows that it changes. `Text.from` clears them, so a new rope sees a font that loaded.
- The width is exact when the width function obeys the separator law: `width(p + s + q) = width(p + s) + width(s + q) - width(s)`.
- The separator `s` is a space or a tab. The option `separators` changes the set.
- The font model of `./fonts` obeys the law for its shaping `dom` and `canvas`, with the sum `exact`.
- `Text.from` keeps the string and makes no tree. The first operation that needs parts makes the tree, for example `chunks`.
- A text of one leaf (256 code units, or the option `chunk`) needs no tree for its width, a slice or an edit. A longer text makes its tree for them.
- Thus a short text that a program only reads has no cost of a tree. In two CI runs, 2,000 labels took 1.06 and 1.02 times the time of plain strings. With a tree they took 1.83 and 1.78 times.
- The first read of `width` measures the text. If the font changes between `Text.from` and that read, the text has the width of the new font.
- `canConcat(other)` gives `true` if the two texts have the same width function and options. `concat` throws for other texts.

## The structure of a text

The entry `./structure` gives the type `Text` as plain data, in the form of `@mark1russell7/structures/catalog`. A check of that package reads `TYPES`.

```ts
import { textStructures } from "@mark1russell7/typeset/structure";
import { Text } from "@mark1russell7/typeset/text";

const widthOf = (text: string): number => 8 * text.length;
const { join } = textStructures("MONO_8", widthOf);
const label = join.op.apply(Text.from("The quick ", widthOf), Text.from("brown fox", widthOf));
console.log(label.toString(), label.width);
```

- The join of two texts is associative, and the empty text is its identity.
- The length of a join is always the sum of the two lengths.
- The width of a join is `width(a) + width(b) + seam`, with `seam = width(t + h) - width(t) - width(h)`.
- Here `t` is the text of `a` from its last separator, and `h` is the text of `b` through its first separator.
- The width is a sum at a join only when its seam is 0. Kerning or a ligature across the join gives another seam.
- For example, a font with a ligature for `fi` can give `f` and `i` 8 px each, and `fi` 12 px. Then the seam is -4 px.

## The layout of a label

```ts
import { canvasAdvance, createMeasurer, layoutText } from "@mark1russell7/typeset/label";

const measurer = createMeasurer(canvasAdvance(context));
const layout = layoutText("A label of a node", { font: "12px sans-serif", measurer, lineHeight: 16, wrapWidth: 160, maxLines: 2 });
console.log(layout.lines, layout.width, layout.height, layout.truncated);
```

- `createMeasurer` keeps the width of each word, so labels that share words share their measures.
- `createTextLayoutCache` keeps the last layouts. `createTextCharset` sizes a label from its characters with no measure.
- The options select the breaker, the hyphens, the justified lines, the direction and the limits of lines and characters.
- `docs/LABEL.md` in the repository gives each rule.

## The font model and the measurer

```ts
import { readFileSync } from "node:fs";
import { createMeasurer, layoutText } from "@mark1russell7/typeset/label";
import { fontAdvance } from "@mark1russell7/typeset/measurer";

const advance = fontAdvance({ faces: [{ family: "Noto Sans", data: readFileSync("NotoSans.ttf") }], engine: "freetype" });
const layout = layoutText("The quick brown fox", { font: "16px Noto Sans", measurer: createMeasurer(advance), lineHeight: 20, wrapWidth: 80 });
```

- The host gives the bytes of each font file. The package has no font file.
- `fontAdvance` reads the CSS font, and finds the face with the CSS rules of the family, the style and the weight.
- Each run of the text gets the first family with a glyph for its first character.
- The width of a run is `measureWidth` of `./fonts`, with the script of the run and the rules of one engine of `engines`.
- The engine rows are `freetype` (Chromium on Linux), `coretext` (macOS) and `directwrite` (Windows).
- `readFont` reads TrueType, OpenType and WOFF2 files. A WOFF2 file needs a Brotli decompress function, for example `brotliDecompressSync` of `node:zlib`.

## The web fonts of a page

A text has a different width in the fallback font. Thus a page measures its text after its web fonts come.

```ts
import { onWebFonts, waitForWebFonts } from "@mark1russell7/typeset/web-fonts";

const stop = onWebFonts(() => drawAgain());

const wait = await waitForWebFonts(['700 40px "Overpass"'], { limitMs: 1200 });
if (wait.state === "failed") record(wait.error);
draw();
```

- `onWebFonts` calls the page for each load of new fonts, and it gives the function that stops the calls.
- `waitForWebFonts` waits for the late style sheets, and then for the fonts. Its result is `loaded`, `late` or `failed`, and it does not throw.
- A late style sheet has `media="print"` until it comes. Before that, `document.fonts.ready` resolves at once, and the page knows no web font.
- The option `lateSheets` is the selector of these sheets. A print sheet that is in the page already gives no wait.
- `measuresBeforeFonts(sources)` finds a page that measures its text with no wait, from the text of its files. It is a check for a test.

The repository [metrograph-labs/typeset](https://github.com/metrograph-labs/typeset) has the report of the breakers in `docs/BREAKING.md`.
