/**
 * The measures of the file `kpi.json` of the site, format `kpi/1`. A reader outside the site takes the measures of the
 * project from this file. Each value comes from a record of CI in `data`, so no person writes a number.
 * The script `scripts/kpi.ts` writes the file after the build of the site. The gate of this module then stops the build
 * when the file is missing. It also stops the build when the file has no measure with a time.
 */
import { KPI_FILE, KpiError, readKpi, type KpiMeasure } from "@mark1russell7/site-pages";
import type { ConformanceRecord } from "./segments.ts";
import { stackLimit64, type ArmSnapshot, type Snapshot } from "./snapshot.ts";

/** The name of the project in `kpi.json`. */
export const KPI_PROJECT = "typeset";

/** The official test files of Unicode that the measure `unicode-files-at-100` counts. */
export const UNICODE_FILES: readonly string[] = ["GraphemeBreakTest", "WordBreakTest", "LineBreakTest", "BidiTest", "BidiCharacterTest"];

/** The rows of the conformance record that are a report and not a gate. `canvasWords` is the word split of the canvas model. */
export const REPORT_ROWS: ReadonlySet<string> = new Set(["canvasWords"]);

/** The bound of each cell of the engine summary of an arm, in px: 1.28 in 1/64 px. */
export const ARM_BOUND_PX: number = stackLimit64 / 64;

/** The records of CI that give the measures, each with the time of its data. */
export interface KpiSources {
  readonly conformance: ConformanceRecord;
  /** The time of the conformance record, in UTC. A shallow clone does not know it. */
  readonly conformanceAt: string | undefined;
  /** The snapshot of a fonts run. It holds the time of its run. */
  readonly snapshot: Snapshot;
}

/**
 * This function gives the count of the official test files of Unicode at 100 %. A file counts when the record has a row
 * of a function for it, and each such row passed all its tests. A report row does not count.
 */
export function unicodeFilesAt100(record: ConformanceRecord): number {
  return UNICODE_FILES.filter((file) => {
    const rows = record.rows.filter((row) => row.file === file && !REPORT_ROWS.has(row.function));
    return rows.length > 0 && rows.every((row) => row.total > 0 && row.passed === row.total);
  }).length;
}

/** This function tells if each cell of the engine summary of an arm has samples and a worst error in the bound. */
export function armWithinBound(arm: ArmSnapshot): boolean {
  const cells = Object.values(arm.engineSummary).flatMap((lengths) => Object.values(lengths ?? {}));
  return cells.length > 0 && cells.every((cell) => cell !== undefined && cell.n > 0 && Math.abs(cell.worstPx) <= ARM_BOUND_PX);
}

/** This function gives the count of the arms of a fonts run where each cell of the engine summary is in the bound. */
export function armsWithinBound(snapshot: Snapshot): number {
  return snapshot.arms.filter(armWithinBound).length;
}

/** This function gives the measures of `kpi.json` from the records of CI. Each measure has the time of its record, when the time is known. */
export function typesetMeasures(sources: KpiSources): KpiMeasure[] {
  return [
    {
      id: "unicode-files-at-100",
      value: unicodeFilesAt100(sources.conformance),
      unit: "files",
      ...(sources.conformanceAt === undefined ? {} : { at: sources.conformanceAt }),
      notCounted: `The count reads data/conformance.json, the record of CI run ${sources.conformance.run}. It leaves out the row canvasWords, a report of the canvas model and not a gate.`,
    },
    {
      id: "arms-within-bound",
      value: armsWithinBound(sources.snapshot),
      unit: "arms",
      at: sources.snapshot.run.time,
      notCounted: `The count reads data/ci-snapshot.json, the summaries of fonts run ${sources.snapshot.run.id}. An arm with a cell of no samples does not count.`,
    },
  ];
}

/** This function gives the newest time of the measures, which is the time of the data of the file. */
export function newestTime(measures: readonly KpiMeasure[]): string {
  const newest = measures.flatMap((measure) => measure.at ?? []).sort((a, b) => Date.parse(b) - Date.parse(a))[0];
  if (newest === undefined) throw new Error("No measure has a time.");
  return newest;
}

/**
 * This function gives the faults of the built `kpi.json`, or an empty list. It is the gate of the build of the site.
 *
 * @param text - The text of the file, or `undefined` when the build has no file.
 * @param now - The time of the check, in milliseconds.
 */
export function kpiFaults(text: string | undefined, now?: number): string[] {
  if (text === undefined) return [`The built site has no ${KPI_FILE}.`];
  try {
    const file = readKpi(text, now);
    return file.measures.some((measure) => measure.at !== undefined) ? [] : [`${KPI_FILE} has no measure with a time.`];
  } catch (error) {
    if (error instanceof KpiError) return [...error.problems];
    throw error;
  }
}
