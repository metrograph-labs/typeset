import { seedOf } from "@mark1russell7/rigor-generators";
import * as fc from "fast-check";
import { describe, expect, it, vi } from "vitest";
import { type FontPage, LATE_SHEET, measuresBeforeFonts, onWebFonts, waitForWebFonts } from "./web-fonts.ts";

/** This function gives a page with `late` late style sheets. `loads` keeps each font that the wait loads, and `fonts` sends the event of the browser. */
function pageOf(late: number, load: (font: string) => Promise<unknown> = () => Promise.resolve([])): { page: FontPage; links: EventTarget[]; fonts: EventTarget; loads: string[] } {
  const links = Array.from({ length: late }, () => Object.assign(new EventTarget(), { sheet: null as unknown }));
  const loads: string[] = [];
  const fonts = Object.assign(new EventTarget(), {
    load: (font: string) => {
      loads.push(font);
      return load(font);
    },
  });
  return { page: { querySelectorAll: (selector) => (selector === LATE_SHEET ? links : []), fonts: fonts as unknown as NonNullable<FontPage["fonts"]> }, links, fonts, loads };
}

describe("onWebFonts", () => {
  it("calls again for each load of fonts, until the page stops it", () => {
    const { page, fonts } = pageOf(0);
    const again = vi.fn();
    const stop = onWebFonts(again, page);
    expect(again).not.toHaveBeenCalled();
    fonts.dispatchEvent(new Event("loadingdone"));
    fonts.dispatchEvent(new Event("loadingdone"));
    expect(again).toHaveBeenCalledTimes(2);
    stop();
    fonts.dispatchEvent(new Event("loadingdone"));
    expect(again).toHaveBeenCalledTimes(2);
  });

  it("does nothing in a browser with no font set", () => {
    expect(() => onWebFonts(() => {}, { querySelectorAll: () => [] })()).not.toThrow();
  });
});

describe("waitForWebFonts", () => {
  it("loads the fonts only after the late sheets came, because the page does not know them before", async () => {
    const { page, links, loads } = pageOf(2);
    const came = waitForWebFonts(["700 40px A"], { limitMs: 5000, page });
    links[0]!.dispatchEvent(new Event("load"));
    await new Promise((resolve) => setImmediate(resolve));
    expect(loads).toEqual([]);
    links[1]!.dispatchEvent(new Event("load"));
    expect(await came).toEqual({ state: "loaded" });
    expect(loads).toEqual(["700 40px A"]);
  });

  it("does not wait for a print sheet that is in the page already", async () => {
    const { page, links } = pageOf(1);
    Object.assign(links[0]!, { sheet: {} });
    expect(await waitForWebFonts(["1px A"], { limitMs: 5000, page })).toEqual({ state: "loaded" });
  });

  it("waits only for the sheets of the selector", async () => {
    expect(await waitForWebFonts(["1px A"], { limitMs: 5000, page: pageOf(1).page, lateSheets: "link.fonts" })).toEqual({ state: "loaded" });
  });

  it("gives late at the time limit, and failed with the error of a sheet or a font", async () => {
    expect(await waitForWebFonts(["1px A"], { limitMs: 5, page: pageOf(1).page })).toEqual({ state: "late" });
    const { page, links } = pageOf(1);
    const came = waitForWebFonts(["1px A"], { limitMs: 5000, page });
    links[0]!.dispatchEvent(new Event("error"));
    expect(await came).toMatchObject({ state: "failed", error: { message: "A style sheet of the fonts did not load." } });
    const broken = new Error("no network");
    expect(await waitForWebFonts(["1px A"], { page: pageOf(0, () => Promise.reject(broken)).page })).toEqual({ state: "failed", error: broken });
  });

  it("gives the result of a plain model for each mix of late sheets and fonts, and leaves no timer (property, seeded)", async () => {
    const sheet = fc.record({ outcome: fc.constantFrom("load", "load", "ready", "error", "never"), order: fc.nat(99) });
    const font = fc.record({ name: fc.constantFrom("400 12px A", "700 40px B", "1em C"), loads: fc.boolean() });
    vi.useFakeTimers();
    try {
      await fc.assert(
        fc.asyncProperty(fc.array(sheet, { maxLength: 4 }), fc.array(font, { maxLength: 3 }), async (sheets, fonts) => {
          let next = 0;
          const { page, links, loads } = pageOf(sheets.length, () => (fonts[next++]!.loads ? Promise.resolve([]) : Promise.reject(new Error("no font"))));
          for (const [i, { outcome }] of sheets.entries()) if (outcome === "ready") Object.assign(links[i]!, { sheet: {} });
          const done = vi.fn();
          void waitForWebFonts(fonts.map((one) => one.name), { limitMs: 1000, page }).then(done);
          const events = sheets.map(({ outcome, order }, i) => ({ outcome, order, link: links[i]! })).filter(({ outcome }) => outcome === "load" || outcome === "error");
          for (const { outcome, link } of events.sort((a, b) => a.order - b.order)) link.dispatchEvent(new Event(outcome));

          const has = (outcome: string): boolean => sheets.some((one) => one.outcome === outcome);
          const fontsAsked = !has("error") && !has("never");
          const state = has("error") ? "failed" : has("never") ? "late" : fonts.every((one) => one.loads) ? "loaded" : "failed";
          await vi.advanceTimersByTimeAsync(999);
          expect(done).toHaveBeenCalledTimes(state === "late" ? 0 : 1);
          // Before the limit, only a wait that did not end has a timer.
          expect(vi.getTimerCount()).toBe(state === "late" ? 1 : 0);
          await vi.advanceTimersByTimeAsync(1);
          expect(done).toHaveBeenCalledTimes(1);
          expect(done.mock.lastCall).toMatchObject([{ state }]);
          expect(loads).toEqual(fontsAsked ? fonts.map((one) => one.name) : []);
        }),
        { seed: seedOf("typeset/web-fonts"), numRuns: 500 },
      );
    } finally {
      vi.useRealTimers();
    }
  });

  it("takes the document of the page, and a browser with no font set needs no load", async () => {
    vi.stubGlobal("document", { querySelectorAll: () => [] });
    try {
      expect(await waitForWebFonts(["1px A"])).toEqual({ state: "loaded" });
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe("measuresBeforeFonts", () => {
  const FONT = '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=A">';
  const MEASURE = "const w = ctx.measureText(word).width;";

  it("finds a web font and a measure with no wait, also in two files of the page", () => {
    expect(measuresBeforeFonts([FONT, MEASURE])).toBe(true);
    // `ready` resolves before a late sheet comes, so it is not a wait.
    expect(measuresBeforeFonts([FONT, MEASURE, "await document.fonts.ready;"])).toBe(true);
    expect(measuresBeforeFonts(["@font-face { font-family: A }", "vp.getBBox()"])).toBe(true);
  });

  it("permits a page with a wait, a page with no web font and a page with no measure", () => {
    expect(measuresBeforeFonts([FONT, MEASURE, "onWebFonts(draw);"])).toBe(false);
    expect(measuresBeforeFonts([FONT, MEASURE, "await waitForWebFonts([]);"])).toBe(false);
    expect(measuresBeforeFonts([MEASURE])).toBe(false);
    expect(measuresBeforeFonts([FONT])).toBe(false);
  });

  it("takes the patterns of the page, also with the flag g", () => {
    const patterns = { webFont: /theme\.css/g, wait: /fontsDone\(/g };
    for (const _ of [1, 2]) expect(measuresBeforeFonts(['<link href="/theme.css">', MEASURE], patterns)).toBe(true);
    expect(measuresBeforeFonts(['<link href="/theme.css">', MEASURE, "fontsDone()"], patterns)).toBe(false);
  });
});
