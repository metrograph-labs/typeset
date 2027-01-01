import { readFileSync } from "node:fs";
import { armOrder, balancedRounds } from "@mark1russell7/rigor-bench";
import type { ArmProcess } from "@mark1russell7/rigor-bench/fresh";
import { Text } from "@mark1russell7/typeset/text";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cases, pageLabels } from "./cases.ts";
import { costLimit, limitRuns, pairsOf, readTextCost, runTextCost, textArms, textRounds, type CostRun } from "./gate.ts";

/** This function gives the processes of a run: each arm has its time, with a fixed noise of at most 1 % in each process. */
function processesOf(times: Readonly<Record<string, number>>, rounds = textRounds): ArmProcess[] {
  return Array.from({ length: rounds }, (_, round) => armOrder(textArms, round).map((arm, position) => ({ arm: arm.id, case: arm.case, round, position, ms: times[arm.id]! * (1 + (((round * 7 + position * 3) % 11) - 5) / 500) }))).flat() as ArmProcess[];
}

const plain = { "text.strings": 1, "text.strings#aa": 1 };
const runsOf = (bounds: readonly number[]): CostRun[] => bounds.map((bound, job) => ({ run: "1", job, cpu: "a CPU", bound }));

afterEach(() => {
  vi.restoreAllMocks();
});

describe("the cases of the text cost", () => {
  it("each arm draws the same 2,000 labels, and only the arm text.trees asks for the parts of each text", () => {
    // The count of trees is not visible here: `lazy.test.ts` of typeset counts them, and the ratio of the gate shows them
    const chunks = vi.spyOn(Text.prototype, "chunks");
    const results = Object.entries(cases).map(([name, benchCase]) => {
      chunks.mockClear();
      return { name, result: benchCase.run(benchCase.setup()), asked: chunks.mock.calls.length };
    });
    expect(new Set(results.map(({ result }) => result)).size).toBe(1);
    expect(results.map(({ name, asked }) => [name, asked])).toEqual([
      ["text.strings", 0],
      ["text.texts", 0],
      ["text.trees", pageLabels],
    ]);
  });

  it("the arms are the cases and one second arm of the strings, in a balanced count of rounds", () => {
    expect(textArms.map((arm) => arm.case).sort()).toEqual([...Object.keys(cases), "text.strings"].sort());
    expect(textRounds % balancedRounds(textArms.length)).toBe(0);
  });
});

describe("the read of the text cost", () => {
  const limit = 1.2;

  it("passes when a text costs almost the same as a string", () => {
    const read = readTextCost(processesOf({ ...plain, "text.texts": 1.04, "text.trees": 1.8 }), limit);
    expect(read.gate.outcome).toBe("pass");
    expect(read.texts.ratio).toBeCloseTo(1.04, 1);
    expect(read.cases).toMatchObject([{ case: "text.texts/middle", outcome: "within" }, { case: "text.texts", outcome: "within", limit }]);
  });

  it("blocks when each text makes its tree at the start", () => {
    const read = readTextCost(processesOf({ ...plain, "text.texts": 1.8, "text.trees": 1.8 }), limit);
    expect(read.gate).toMatchObject({ outcome: "block", blocks: ["text.texts/middle", "text.texts"] });
  });

  it("is a no read when the arm with the trees does not go above the limit, because the run cannot see the fault", () => {
    const read = readTextCost(processesOf({ ...plain, "text.texts": 1.04, "text.trees": 1.05 }), limit);
    expect(read.gate).toMatchObject({ outcome: "no read", noRead: ["text.texts/middle", "text.trees"] });
  });

  it("is a no read when the two equal arms differ by more than the room under the limit", () => {
    const read = readTextCost(processesOf({ "text.strings": 1, "text.strings#aa": 1.3, "text.texts": 1.04, "text.trees": 1.8 }), limit);
    expect(read.gate.outcome).toBe("no read");
  });

  it("with no limit, passes when a text is nearer to a string than to a text with a tree, and gives the bound for the limit", () => {
    // The ratios of the second run in CI
    const read = readTextCost(processesOf({ ...plain, "text.texts": 1.02, "text.trees": 1.78 }), null);
    expect(read.gate.outcome).toBe("pass");
    expect(read.texts.bound).toBeGreaterThan(1.02);
    expect(read.cases).toMatchObject([{ case: "text.texts/middle", outcome: "within", limit: read.middle }]);
    expect(read.cases).toHaveLength(1);
  });

  it("with no limit, blocks when a text costs the same as a text with a tree", () => {
    const read = readTextCost(processesOf({ ...plain, "text.texts": 1.8, "text.trees": 1.8 }), null);
    expect(read.gate).toMatchObject({ outcome: "block", blocks: ["text.texts/middle"] });
  });

  it("with no limit, blocks when a text with no tree is slow for a different reason", () => {
    const read = readTextCost(processesOf({ ...plain, "text.texts": 1.5, "text.trees": 1.8 }), null);
    expect(read.middle).toBeCloseTo(Math.sqrt(1.8), 1);
    expect(read.gate.outcome).toBe("block");
  });

  it("with no limit, is a no read and not a block when the noise reaches the middle", () => {
    const read = readTextCost(processesOf({ "text.strings": 1, "text.strings#aa": 1.35, "text.texts": 1.04, "text.trees": 1.8 }), null);
    expect(read.gate.outcome).toBe("no read");
  });

  it("with no limit, is a no read with no value when the run cannot see the cost of a tree", () => {
    const read = readTextCost(processesOf({ ...plain, "text.texts": 1, "text.trees": 1 }), null);
    expect(read.gate.outcome).toBe("no read");
    expect(read.cases).toEqual([{ case: "text.texts/middle", outcome: "cannot decide" }]);
  });

  it("refuses a run with a missing process", () => {
    const processes = processesOf({ ...plain, "text.texts": 1, "text.trees": 2 });
    expect(() => pairsOf(processes.filter((p) => p.arm !== "text.texts"), "text.strings", "text.texts")).toThrow(/24 and 0 rounds/);
    const moved = processes.map((p) => (p.arm === "text.texts" && p.round === 3 ? { ...p, round: 99 } : p));
    expect(() => pairsOf(moved, "text.strings", "text.texts")).toThrow(/no time in round 3/);
  });
});

describe("the limit of the text cost", () => {
  it("is the worst bound plus the spread of the bounds, from 5 runs or more", () => {
    expect(costLimit(runsOf([1.05, 1.06, 1.04, 1.07]))).toBeNull();
    expect(costLimit(runsOf([1.05, 1.06, 1.04, 1.07, 1.05]))).toBeCloseTo(1.07 + 0.03, 10);
  });

  it("the file of the runs has each run one time, with a bound", () => {
    const { runs } = JSON.parse(readFileSync(new URL("./runs.json", import.meta.url), "utf8")) as { runs: readonly CostRun[] };
    expect(new Set(runs.map(({ run, job }) => `${run}/${job}`)).size).toBe(runs.length);
    for (const { run, bound } of runs) {
      expect(run).toMatch(/^\d+$/);
      expect(bound).toBeGreaterThan(0);
    }
    // A limit needs its runs. A part of them is not a limit, so the file has no run or sufficient runs
    expect(runs.length === 0 || runs.length >= limitRuns).toBe(true);
  });
});

describe("the run of the text cost", () => {
  it("starts a fresh process for each arm and each round, and gives a read", async () => {
    const record = await runTextCost({ samples: 1, minSampleMs: 0.01, warmupMs: 0 }, 2);
    expect(record.processes).toHaveLength(2 * textArms.length);
    const read = readTextCost(record.processes, null);
    expect([read.texts.ratio > 0, read.trees.ratio > 0]).toEqual([true, true]);
  }, 60_000);
});
