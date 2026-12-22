/**
 * The choice of the fonts run that gives the snapshot of the site. The functions here start no command: the caller gives
 * the source of the runs. The script `scripts/fonts-run.ts` gives a source that uses `gh` and `git`.
 */
import { errorMessage } from "@mark1russell7/text";
import { armOrder, isObject, snapshotOf, type RunInfo, type Snapshot } from "./snapshot.ts";

/** The count of samples for each cell in the weekly run. A run that a person starts can have another count. */
export const samplesPerCell = 40;

/**
 * The events of a run on the code of this repository. A run of the event `pull_request` can come from a fork, and the
 * branch of a fork can have the name `main`.
 */
const trustedEvents: readonly string[] = ["schedule", "workflow_dispatch"];

/** One passed fonts run of the list. */
export interface FontsRun {
  readonly id: number;
  readonly sha: string;
  /** The ISO time of the start of the run. */
  readonly time: string;
}

/** The source of the runs. Each function can throw, and the caller tries it again. */
export interface RunSource {
  /** This function gives the list of the passed runs on `main`, as `gh run list --json` prints it. */
  readonly list: () => unknown;
  /** This function gives the content of the file `font-widths.json` of each arm of a run. */
  readonly files: (id: number) => readonly unknown[];
  /** This function gives the version of `@mark1russell7/typeset` at a commit. */
  readonly version: (sha: string) => string;
}

/** The result of `freshSnapshot`: the snapshot, and a line for each fault on the way to it. */
export interface FreshSnapshot {
  readonly snapshot: Snapshot;
  /** This field tells if the snapshot is newer than the committed one. */
  readonly changed: boolean;
  readonly warnings: readonly string[];
}

/** This function reads the output of `gh run list --json databaseId,headSha,startedAt,event`. The newest run is first. */
export function fontsRunsOf(value: unknown): FontsRun[] {
  if (!Array.isArray(value)) throw new Error("the list of the runs is not an array");
  return value
    .filter(isObject)
    .flatMap((run): FontsRun[] => {
      const { databaseId: id, headSha: sha, startedAt: time, event } = run;
      if (typeof id !== "number" || typeof sha !== "string" || typeof time !== "string" || Number.isNaN(Date.parse(time))) return [];
      return trustedEvents.includes(String(event)) ? [{ id, sha, time }] : [];
    })
    .sort((a, b) => Date.parse(b.time) - Date.parse(a.time));
}

/** This function makes the snapshot of a run. It throws when an arm is missing or when the run used another sample count. */
export function snapshotOfRun(files: readonly unknown[], run: RunInfo): Snapshot {
  const snapshot = snapshotOf(files, run);
  const missing = armOrder.filter((arm) => !snapshot.arms.some((a) => a.arm === arm));
  if (missing.length > 0) throw new Error(`the run ${run.id} has no data of ${missing.join(", ")}`);
  if (snapshot.corpus.perCell !== samplesPerCell) throw new Error(`the run ${run.id} has ${snapshot.corpus.perCell} samples for each cell, not ${samplesPerCell}`);
  return snapshot;
}

/** This function calls `read` until it gives a value, and throws the last error after `attempts` calls. */
function retry<T>(attempts: number, read: () => T): T {
  for (let attempt = 1; ; attempt++) {
    try {
      return read();
    } catch (error) {
      if (attempt >= attempts) throw error;
    }
  }
}

/**
 * This function gives the snapshot of the newest good run that is newer than the committed snapshot. A fault gives a warning,
 * not an error. The committed snapshot then stays, and the freshness gate judges its age.
 */
export function freshSnapshot(committed: Snapshot, source: RunSource, attempts = 3): FreshSnapshot {
  const warnings: string[] = [];
  const warn = (what: string, error: unknown): void => {
    warnings.push(`${what}: ${errorMessage(error)}`);
  };
  let runs: FontsRun[] = [];
  try {
    runs = retry(attempts, () => fontsRunsOf(source.list()));
  } catch (error) {
    warn("the list of the fonts runs did not load", error);
  }
  for (const run of runs) {
    if (Date.parse(run.time) <= Date.parse(committed.run.time)) break;
    try {
      const files = retry(attempts, () => source.files(run.id));
      const snapshot = snapshotOfRun(files, { id: run.id, branch: "main", sha: run.sha, time: run.time, version: source.version(run.sha) });
      return { snapshot, changed: true, warnings };
    } catch (error) {
      warn(`the fonts run ${run.id} gives no snapshot`, error);
    }
  }
  return { snapshot: committed, changed: false, warnings };
}

/** This function gives the text of the snapshot file, with one line for each arm. So a diff shows the arms that changed. */
export function snapshotText(snapshot: Snapshot): string {
  const { arms, ...head } = snapshot;
  return `${JSON.stringify(head).slice(0, -1)},"arms":[\n${arms.map((arm) => JSON.stringify(arm)).join(",\n")}\n]}\n`;
}
