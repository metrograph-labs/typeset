/**
 * The probe of the home page. The site check starts it in a browser after the build, on each pull request and before each deployment.
 * A failed check stops the job.
 *
 * The probe drives the sections that use only the files of the site. The lab gets its font from another host. So the probe accepts
 * the measured widths or the message of the lab.
 *
 * The site check reads this TypeScript file directly. It removes the types and the `export` line, and it starts the
 * result as the body of an async function.
 */

// The site check gives these helpers to the probe.
declare const check: (name: string, ok: unknown, detail?: unknown) => boolean;
declare const until: <T>(fn: () => T | Promise<T>, ms?: number) => Promise<T>;
declare const $: (selector: string) => Element | null;
declare const $$: (selector: string) => Element[];
declare const click: (target: string | Element) => void;

/** The first font has a size of some megabytes, so a slow network gets a large margin. */
const FONT_MS = 30000;
/** A file of the site loads in less than a second, so a slow runner gets a large margin. */
const FILE_MS = 15000;

const text = (selector: string): string => $(selector)?.textContent?.trim() ?? "";
const count = (selector: string): number => $$(selector).length;

/** This function sets the value of a control and tells the page. */
const set = (selector: string, value: string, event: "change" | "input"): void => {
  const control = $(selector) as HTMLInputElement | HTMLSelectElement;
  control.value = value;
  control.dispatchEvent(new Event(event, { bubbles: true }));
};

// The recorded data: the page draws it from the files of the build.
check("a tile shows each CI platform", await until(() => count("#tiles .tile") >= 4), count("#tiles .tile"));
check("the CI table has cells", count("#ci-table td") > 40, count("#ci-table td"));
check("the CI section names its run", /fonts run \d+, \d{4}-\d{2}-\d{2}, commit [0-9a-f]{7}/.test(text("#ci-run")), text("#ci-run"));
check("the CI section has the data stamp", text("#ci .data-stamp").includes("The age limit of this data is"), text("#ci .data-stamp"));
const ciBefore = text("#ci-table");
set("#ci-model", "plain", "change");
check("the model with no rounding gives other CI values", await until(() => text("#ci-table") !== ciBefore), text("#ci-table").slice(0, 80));

// The segments: the tables of the package divide the text of the lab.
const places = text("#seg-count");
check("the lab text has line break places", /\d/.test(places), places);
click('input[name="seg-kind"][value="graphemes"]');
check("another kind of segment gives another count", await until(() => text("#seg-count") !== places), text("#seg-count"));
check("the test files of Unicode have rows", count("#seg-table tbody tr") >= 3, count("#seg-table tbody tr"));

// The justified lines: the patterns of each language are a separate file of the build.
const linesLoaded = (): boolean => text("#jl-status") === "" && count("#jl-fit-box .jl-row") > 1;
check("total fit gives lines with the first language", await until(linesLoaded, FILE_MS), text("#jl-status"));
const firstLines = text("#jl-fit-box");
const language = $("#jl-language") as HTMLSelectElement;
const other = [...language.options].find((option) => option.value !== language.value);
check("the section has another language", other !== undefined, language.options.length);
if (other !== undefined) set("#jl-language", other.value, "change");
check("another language loads its patterns and gives other lines", await until(() => linesLoaded() && text("#jl-fit-box") !== firstLines, FILE_MS), text("#jl-status"));
const wide = count("#jl-fit-box .jl-row");
set("#jl-width", "160", "input");
check("a narrow width gives more lines", await until(() => count("#jl-fit-box .jl-row") > wide), count("#jl-fit-box .jl-row"));

// The breakers: a second script of the page loads the record and mounts the explorer.
check("the breakers show their facts", await until(() => count("#breakers-tiles .tile") === 3, FILE_MS), text("#breakers-explorer").slice(0, 120));
check("the breakers show the fits", count("#breakers-fits tr") > 1, count("#breakers-fits tr"));
check("the explorer draws a chart", await until(() => count("#breakers-explorer svg, #breakers-explorer canvas") > 0), text("#breakers-explorer").slice(0, 120));

// The lab: the widths of the first font, or a clear message when the host of the fonts has a fault.
const measured = (): boolean => /\d/.test(text("#r-canvas")) && /\d/.test(text("#r-model"));
const refused = (): boolean => $("#status")?.hasAttribute("data-error-view") === true && text("#status").startsWith("The font did not load: ");
await until(() => measured() || refused(), FONT_MS);
check("the lab measures the text or tells why it cannot", measured() || refused(), text("#status"));
if (measured()) {
  // The rounding of the advances depends on the font settings of the system. So the limit is a share of the width, not a part of a pixel.
  const share = Math.abs(Number(text("#r-model").replaceAll(",", "")) / Number(text("#r-canvas").replaceAll(",", "")) - 1);
  check("the model of the lab is less than 5 % from the canvas", share < 0.05, `${text("#r-model")} against ${text("#r-canvas")}`);
  check("the lab shows the glyphs of a word", count("#glyphs tbody tr") > 0, count("#glyphs tbody tr"));
}

export {};
