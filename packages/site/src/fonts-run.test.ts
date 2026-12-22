import { existsSync, readFileSync } from "node:fs";
import { checkFreshness, parseDataStamps } from "@mark1russell7/site-pages";
import { describe, expect, it } from "vitest";
import { fontsRunsOf, freshSnapshot, samplesPerCell, snapshotOfRun, snapshotText, type RunSource } from "./fonts-run.ts";
import { armOrder, readSnapshot, snapshotOf, type RunInfo } from "./snapshot.ts";
import { siteDataStamps, snapshotLimitDays } from "./stamps.ts";

const old: RunInfo = { id: 1, branch: "main", sha: "a".repeat(40), time: "2026-12-01T08:00:00Z", version: "0.8.0" };

function armFile(arm: string, perCell = samplesPerCell): Record<string, unknown> {
  return { schema: "typeset-font-widths/3", arm, scale: 1, platform: "test", chromium: "159.0", models: { engine: "freetype", rounding: "pixel" }, corpus: { seed: 1, perCell, samples: 1920, fingerprint: "f" }, fonts: { commit: "abc" }, summary: {}, engineSummary: {}, extraSummary: {}, engineExtraSummary: {}, records: [] };
}

const fourArms = armOrder.map((arm) => armFile(arm));
const committed = snapshotOf(fourArms, old);

function listed(id: number, day: string, event = "schedule"): Record<string, unknown> {
  return { databaseId: id, headSha: String(id % 10).repeat(40), startedAt: `${day}T08:00:00Z`, event };
}

/** A source with the given runs and files. `faults` counts the calls of each function that throw before the first good call. */
function sourceOf(runs: unknown, files: Record<number, readonly unknown[]>, faults: { list?: number; files?: number } = {}): RunSource & { calls: string[] } {
  const left = { list: 0, files: 0, ...faults };
  const calls: string[] = [];
  const fault = (name: "list" | "files"): void => {
    calls.push(name);
    if (left[name]-- > 0) throw new Error("HTTP 502");
  };
  return {
    calls,
    list: () => (fault("list"), runs),
    files: (id) => (fault("files"), files[id] ?? []),
    version: () => "0.8.2",
  };
}

describe("fontsRunsOf", () => {
  it("gives the newest run first and leaves out a run of a pull request and a bad row", () => {
    const runs = fontsRunsOf([listed(2, "2026-12-07"), listed(4, "2026-12-20", "pull_request"), listed(3, "2026-12-14", "workflow_dispatch"), { databaseId: "5" }, null]);
    expect(runs.map((run) => run.id)).toEqual([3, 2]);
  });

  it("refuses a value that is not a list", () => {
    expect(() => fontsRunsOf({ message: "Not Found" })).toThrow(/not an array/);
  });
});

describe("snapshotOfRun", () => {
  it("refuses a run with a missing arm and a run with another sample count", () => {
    expect(() => snapshotOfRun(fourArms.slice(1), old)).toThrow(/no data of linux-1/);
    expect(() => snapshotOfRun(armOrder.map((arm) => armFile(arm, 5)), old)).toThrow(/5 samples/);
  });
});

describe("freshSnapshot", () => {
  it("takes the newest run, with its time, its commit and its version", () => {
    const result = freshSnapshot(committed, sourceOf([listed(2, "2026-12-07"), listed(3, "2026-12-14")], { 2: fourArms, 3: fourArms }));
    expect(result.changed).toBe(true);
    expect(result.warnings).toEqual([]);
    expect(result.snapshot.run).toEqual({ id: 3, branch: "main", sha: "3".repeat(40), time: "2026-12-14T08:00:00Z", version: "0.8.2" });
  });

  it("goes on after two faults of each call", () => {
    const source = sourceOf([listed(3, "2026-12-14")], { 3: fourArms }, { list: 2, files: 2 });
    expect(freshSnapshot(committed, source).snapshot.run.id).toBe(3);
    expect(source.calls).toEqual(["list", "list", "list", "files", "files", "files"]);
  });

  it("takes the run before a run with a missing arm, and names the fault", () => {
    const result = freshSnapshot(committed, sourceOf([listed(3, "2026-12-14"), listed(2, "2026-12-07")], { 2: fourArms, 3: fourArms.slice(1) }));
    expect(result.snapshot.run.id).toBe(2);
    expect(result.warnings).toEqual(["the fonts run 3 gives no snapshot: the run 3 has no data of linux-1"]);
  });

  it("keeps the committed snapshot when each call fails", () => {
    const list = freshSnapshot(committed, sourceOf([], {}, { list: 9 }));
    expect(list).toEqual({ snapshot: committed, changed: false, warnings: ["the list of the fonts runs did not load: HTTP 502"] });
    const files = freshSnapshot(committed, sourceOf([listed(3, "2026-12-14")], { 3: fourArms }, { files: 9 }));
    expect(files.changed).toBe(false);
    expect(files.warnings).toEqual(["the fonts run 3 gives no snapshot: HTTP 502"]);
  });

  it("does not replace the committed snapshot with its own run or an older run", () => {
    const source = sourceOf([listed(1, "2026-12-01"), listed(9, "2026-11-24")], { 1: fourArms, 9: fourArms });
    expect(freshSnapshot(committed, source)).toEqual({ snapshot: committed, changed: false, warnings: [] });
    expect(source.calls).toEqual(["list"]);
  });

  it("writes a file that reads back as the same snapshot, with one line for each arm", () => {
    const text = snapshotText(committed);
    expect(readSnapshot(JSON.parse(text))).toEqual(JSON.parse(JSON.stringify(committed)));
    expect(text.split("\n").filter((line) => line.startsWith('{"arm"'))).toHaveLength(4);
  });
});

describe("the data stamp of the site", () => {
  const file = readSnapshot(JSON.parse(readFileSync(new URL("../data/ci-snapshot.json", import.meta.url), "utf8")));
  const stamps = siteDataStamps(file.run);
  const times = [{ name: "@mark1russell7/typeset", version: file.run.version, date: file.run.time }];
  const after = (days: number): string => new Date(Date.parse(file.run.time) + days * 86_400_000).toISOString();

  it("is a stamp that the freshness gate accepts, for the run of the committed snapshot on main", () => {
    expect(parseDataStamps(stamps)).toMatchObject({ ok: true });
    expect(file.run.branch).toBe("main");
    expect(file.run.sha).toMatch(/^[0-9a-f]{40}$/);
  });

  it("fails the gate one day after the limit and not one day before it", () => {
    // The other rule of the gate reads the schedule of the workflow. The gate of the site config runs it.
    const old = (days: number): readonly string[] => checkFreshness(stamps, { now: after(days), times }).faults.filter((fault) => fault.includes("days old"));
    expect(old(snapshotLimitDays - 1)).toEqual([]);
    expect(old(snapshotLimitDays + 1)).toEqual([expect.stringContaining(`the run ${file.run.id} is 15.0 days old, over the limit of 14`)]);
  });
});

describe("the site config", () => {
  const root = new URL("../../../", import.meta.url);
  const config = JSON.parse(readFileSync(new URL(".github/site.json", root), "utf8")) as Record<string, unknown>;

  it("gets the snapshot before the build and gives the stamps to the freshness gate", () => {
    const script = /^node (\S+) && pnpm --filter @typeset\/site run build$/.exec(String(config["build"]))?.[1] ?? "";
    expect(existsSync(new URL(script, root))).toBe(true);
    expect(config["github-token"]).toBe(true);
    expect(config["data-stamps"]).toBe(`${String(config["out"])}/data-stamps.json`);
  });

  it("opens the built site in a browser with the probe of the home page", () => {
    expect(config["site-check"]).toBe(true);
    expect(String(config["site-check-pages"]).split(",")).toContain("/");
    expect(existsSync(new URL(String(config["site-check-probe"]), root))).toBe(true);
  });
});
