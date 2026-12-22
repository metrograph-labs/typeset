import { readFileSync } from "node:fs";
import { kpiText, kpiFile } from "@mark1russell7/site-pages";
import type { Cell } from "@typeset/widths";
import { describe, expect, it } from "vitest";
import { ARM_BOUND_PX, KPI_PROJECT, armsWithinBound, kpiFaults, newestTime, typesetMeasures, unicodeFilesAt100 } from "./kpi.ts";
import { readConformance, type ConformanceRecord, type ConformanceRow } from "./segments.ts";
import { readSnapshot, type ArmSnapshot, type Snapshot } from "./snapshot.ts";

const NOW = Date.parse("2026-12-19T12:00:00Z");
const AT = "2026-11-09T08:17:20Z";
const RUN_AT = "2026-12-14T17:15:16Z";
const COMMIT = "3156518d6d4c93152d2974f4b59611ce146ff41b";

const row = (file: string, fn: string, passed: number, total: number): ConformanceRow => ({ function: fn, file, passed, total });

function record(rows: readonly ConformanceRow[]): ConformanceRecord {
  return { run: "1", head: COMMIT, unicodeVersion: "17.0.0", runtime: "Node", rows };
}

const ALL_PASS: readonly ConformanceRow[] = [
  row("GraphemeBreakTest", "graphemes", 766, 766),
  row("WordBreakTest", "wordBreaks", 1944, 1944),
  row("LineBreakTest", "lineBreaks", 19338, 19338),
  row("BidiTest", "resolveLevels", 10, 10),
  row("BidiTest", "visualIndexes", 10, 10),
  row("BidiCharacterTest", "resolveLevels", 7, 7),
  row("BidiCharacterTest", "visualIndexes", 7, 7),
  row("WordBreakTest", "canvasWords", 396, 1944),
];

function cell(worstPx: number, n = 10): Cell {
  return { n, excluded: 0, worstPx, meanPx: 0, p90Px: 0, worstRelative: 0, pixelExact: n, pixelWorstPx: 0, worst: { sample: "latin/line/1", font: "noto-sans", size: 16, error: worstPx } };
}

function arm(name: string, cells: Record<string, Cell>): ArmSnapshot {
  return { arm: name, scale: 1, platform: "test", chromium: "1", engine: "freetype", rounding: "pixel", summary: {}, engineSummary: { latin: cells, emoji: { word: cell(0) } }, extraSummary: {}, engineExtraSummary: {} };
}

function snapshot(arms: readonly ArmSnapshot[]): Snapshot {
  return { schema: "typeset-site-snapshot/1", run: { id: 7, branch: "main", sha: COMMIT, time: RUN_AT, version: "0.8.2" }, corpus: { seed: 1, perCell: 1, samples: 1, fingerprint: "0" }, fontsCommit: COMMIT, arms };
}

describe("unicodeFilesAt100", () => {
  it("counts the five files when each row of a function passes, and leaves out the report of the canvas model", () => {
    expect(unicodeFilesAt100(record(ALL_PASS))).toBe(5);
  });

  it("does not count a file with one row under 100 %", () => {
    const rows = ALL_PASS.map((r) => (r.file === "BidiTest" && r.function === "visualIndexes" ? { ...r, passed: 9 } : r));
    expect(unicodeFilesAt100(record(rows))).toBe(4);
  });

  it("does not count a file with no row, or with only a report row", () => {
    expect(unicodeFilesAt100(record(ALL_PASS.filter((r) => r.file !== "LineBreakTest" && r.function !== "wordBreaks")))).toBe(3);
  });
});

describe("armsWithinBound", () => {
  it("counts an arm when each cell of the engine summary has samples and a worst error in the bound", () => {
    expect(armsWithinBound(snapshot([arm("linux-1", { word: cell(0), line: cell(ARM_BOUND_PX) })]))).toBe(1);
  });

  it("does not count an arm with a cell over the bound or a cell of no samples", () => {
    const over = arm("linux-1", { word: cell(ARM_BOUND_PX * 2) });
    const empty = arm("linux-2", { word: cell(0, 0) });
    expect(armsWithinBound(snapshot([over, empty]))).toBe(0);
  });
});

describe("typesetMeasures", () => {
  it("gives each measure with the time of its record, and the file passes the gate", () => {
    const measures = typesetMeasures({ conformance: record(ALL_PASS), conformanceAt: AT, snapshot: snapshot([arm("linux-1", { word: cell(0) })]) });
    expect(measures.map(({ id, value, at }) => ({ id, value, at }))).toEqual([
      { id: "unicode-files-at-100", value: 5, at: AT },
      { id: "arms-within-bound", value: 1, at: RUN_AT },
    ]);
    expect(newestTime(measures)).toBe(RUN_AT);
    expect(kpiFaults(kpiText(kpiFile({ project: KPI_PROJECT, at: newestTime(measures), commit: COMMIT, measures }, NOW)), NOW)).toEqual([]);
  });

  it("gives the Unicode measure no time when git does not know it, and the file still passes the gate", () => {
    const measures = typesetMeasures({ conformance: record(ALL_PASS), conformanceAt: undefined, snapshot: snapshot([arm("linux-1", { word: cell(0) })]) });
    expect(measures.map((measure) => "at" in measure)).toEqual([false, true]);
    expect(kpiFaults(kpiText(kpiFile({ project: KPI_PROJECT, at: newestTime(measures), commit: COMMIT, measures }, NOW)), NOW)).toEqual([]);
  });

  it("has no newest time without a measure with a time", () => {
    expect(() => newestTime([{ id: "unicode-files-at-100", value: 5 }])).toThrow(/No measure has a time/);
  });

  it("reads the committed records of CI with no hand edit", () => {
    const json = (name: string): unknown => JSON.parse(readFileSync(new URL(`../data/${name}`, import.meta.url), "utf8"));
    const measures = typesetMeasures({ conformance: readConformance(json("conformance.json")), conformanceAt: AT, snapshot: readSnapshot(json("ci-snapshot.json")) });
    const [files, arms] = measures.map((measure) => measure.value);
    expect(files).toBe(5);
    expect(arms).toBeGreaterThan(0);
    expect(arms).toBeLessThanOrEqual(4);
  });
});

describe("kpiFaults", () => {
  const file = (measures: readonly object[]): string => JSON.stringify({ format: "kpi/1", project: KPI_PROJECT, at: AT, commit: COMMIT, measures });

  it("fails when the built site has no kpi.json", () => {
    expect(kpiFaults(undefined, NOW)).toEqual(["The built site has no kpi.json."]);
  });

  it("fails when no measure has a time of its own", () => {
    expect(kpiFaults(file([{ id: "unicode-files-at-100", value: 5 }]), NOW)).toEqual(["kpi.json has no measure with a time."]);
  });

  it("fails on a file that is not of the format kpi/1, or that has no measures", () => {
    expect(kpiFaults(file([]), NOW)).toEqual(["The file has no measures."]);
    expect(kpiFaults("{", NOW)[0]).toContain("not JSON");
  });

  it("passes a file with a measure with a time", () => {
    expect(kpiFaults(file([{ id: "unicode-files-at-100", value: 5, at: AT }]), NOW)).toEqual([]);
  });
});

describe("the build of the site", () => {
  it("writes and checks kpi.json after vite build", () => {
    const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as { scripts: Record<string, string> };
    expect(pkg.scripts["build"]).toMatch(/^vite build && node scripts\/kpi\.ts$/);
  });
});
