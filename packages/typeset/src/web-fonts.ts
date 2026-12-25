/**
 * The entry `./web-fonts`: the wait of a page for its web fonts. A page that measures its text needs it, because a text has a different width in the fallback font.
 *
 * - `document.fonts.ready` alone is not sufficient. A page can load a style sheet of fonts late, with `media="print"` until the sheet comes.
 *   Until then the page knows no web font, and `ready` resolves at once. This module waits for these sheets first.
 * - `onWebFonts` is for a page that measures again for each new font. `waitForWebFonts` is for a page that measures one time.
 * - `measuresBeforeFonts` finds a page that measures with no wait, from the text of its files.
 * - The entry has no import. Its types name only the parts of a document that it reads, so a test gives a small object.
 */

/** A link of a style sheet, as this module reads it. `sheet` is `null` until the browser has the style sheet. */
export interface FontSheetLink {
  readonly sheet?: unknown;
  addEventListener(type: "load" | "error", listener: () => void, options: { readonly once: true }): void;
}

/** The part of the `FontFaceSet` of a page that this module reads. */
export interface PageFonts {
  addEventListener(type: "loadingdone", listener: () => void): void;
  removeEventListener(type: "loadingdone", listener: () => void): void;
  load(font: string): PromiseLike<unknown>;
}

/** The parts of a document that this module reads. A `Document` of a browser fits. */
export interface FontPage {
  querySelectorAll(selector: string): Iterable<unknown>;
  readonly fonts?: PageFonts | undefined;
}

/** The selector of a style sheet that a page loads late. Its medium is `print` until it comes. Then the page changes the medium to `all`. */
export const LATE_SHEET = 'link[rel="stylesheet"][media="print"]';

/** The time in ms that `waitForWebFonts` waits by default. After it, the page uses the fallback font. */
export const FONT_WAIT_MS = 1500;

/** The options of `waitForWebFonts`. */
export interface FontWaitOptions {
  /** The longest wait in ms. The default is `FONT_WAIT_MS`. */
  readonly limitMs?: number | undefined;
  /** The selector of the late style sheets. The default is `LATE_SHEET`. A page with a print style sheet of its own gives a more narrow one. */
  readonly lateSheets?: string | undefined;
  /** The document. The default is the document of the page. */
  readonly page?: FontPage | undefined;
}

/** The result of a wait. `loaded`: the fonts came. `late`: the time limit came first. `failed`: a style sheet or a font did not load, with its error. */
export type FontWait = { readonly state: "loaded" } | { readonly state: "late" } | { readonly state: "failed"; readonly error: unknown };

/** The parts of the host that this module uses. The package has no types of a browser. */
interface Host {
  readonly document: FontPage;
  setTimeout(run: () => void, ms: number): unknown;
  clearTimeout(timer: unknown): void;
}

const host = globalThis as unknown as Host;
const pageOf = (page: FontPage | undefined): FontPage => page ?? host.document;

/**
 * This function calls `again` each time that new web fonts are in the page. Thus a page can measure its text again.
 * It gives the function that stops the calls. In a browser with no font set, it does nothing.
 */
export function onWebFonts(again: () => void, page?: FontPage): () => void {
  const { fonts } = pageOf(page);
  const call = (): void => again();
  fonts?.addEventListener("loadingdone", call);
  return () => fonts?.removeEventListener("loadingdone", call);
}

/** This function waits for one late style sheet. A sheet that is in the page already needs no wait. */
const sheetCame = (link: FontSheetLink): Promise<void> =>
  new Promise((resolve, reject) => {
    if (link.sheet) return resolve();
    link.addEventListener("load", () => resolve(), { once: true });
    link.addEventListener("error", () => reject(new Error("A style sheet of the fonts did not load.")), { once: true });
  });

/**
 * This function waits for the late style sheets and then for each font of `fonts`, for example `700 40px "Overpass"`.
 * It does not throw. A page measures its text after each result, and it can record a result that is not `loaded`.
 */
export async function waitForWebFonts(fonts: readonly string[], options: FontWaitOptions = {}): Promise<FontWait> {
  const { limitMs = FONT_WAIT_MS, lateSheets = LATE_SHEET } = options;
  const page = pageOf(options.page);
  const load = async (): Promise<FontWait> => {
    try {
      await Promise.all(([...page.querySelectorAll(lateSheets)] as FontSheetLink[]).map(sheetCame));
      await Promise.all(fonts.map((font) => page.fonts?.load(font)));
      return { state: "loaded" };
    } catch (error) {
      return { state: "failed", error };
    }
  };
  let timer: unknown;
  const limit = new Promise<FontWait>((resolve) => {
    timer = host.setTimeout(() => resolve({ state: "late" }), limitMs);
  });
  const result = await Promise.race([load(), limit]);
  host.clearTimeout(timer);
  return result;
}

/** The patterns of `measuresBeforeFonts`. Each one is about the source text of a page. */
export interface FontSourcePatterns {
  /** A web font: a `@font-face` rule, or the address of a style sheet of fonts. */
  readonly webFont?: RegExp | undefined;
  /** A measure of a text: a canvas, or a text or a group of an SVG. */
  readonly measure?: RegExp | undefined;
  /** A wait for the fonts. */
  readonly wait?: RegExp | undefined;
}

const WEB_FONT = /@font-face|fonts\.googleapis\.com\//;
const MEASURE = /\.(?:measureText|getBBox|getComputedTextLength)\(/;
const WAIT = /\b(?:onWebFonts|waitForWebFonts)\(/;

/**
 * This function tells if a page has a web font and measures its text with no wait of this module. The first layout of such a page depends on the load time.
 * `sources` has the text of each file of one page. A page with its own style sheets or its own wait gives its patterns.
 */
export function measuresBeforeFonts(sources: readonly string[], patterns: FontSourcePatterns = {}): boolean {
  // `search` ignores the state of a pattern with the flag `g`, and `test` does not.
  const has = (what: RegExp): boolean => sources.some((source) => source.search(what) !== -1);
  return has(patterns.measure ?? MEASURE) && has(patterns.webFont ?? WEB_FONT) && !has(patterns.wait ?? WAIT);
}
