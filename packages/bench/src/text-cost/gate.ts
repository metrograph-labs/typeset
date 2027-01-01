/**
 * The gate of the cost of a short text: the time to draw 2,000 labels that are a `Text`, over the time with plain strings.
 * It has its own small run of 4 arms, so it adds approximately one minute to the bench and no arm to its order.
 *
 * The gate has two claims. The first claim is that the cost of a `Text` is nearer to a string than to a `Text` with a tree.
 * Its limit is the geometric middle of the two in the same run.
 * The second claim has a limit from the runs in `runs.json` of this folder. With fewer than 5 runs, the gate reads only
 * the first claim. `docs/BENCH.md` tells the rule.
 */
import { fileURLToPath } from "node:url";
import { gateOf, limitRecordCases, limitVerdict, runLimit, type CaseLimit, type Gate, type GateRecordCase, type PairedTime } from "@mark1russell7/rigor-bench";
import type { ArmProcess, CaseArm } from "@mark1russell7/rigor-bench/fresh";
import type { ChildOptions } from "../child.ts";
import { runBench, type BenchRecord } from "../harness.ts";

/** The arms of the gate. The first two arms are equal, and their ratio is the noise of the run. */
export const textArms: readonly CaseArm[] = [
  { id: "text.strings", case: "text.strings" },
  { id: "text.strings#aa", case: "text.strings" },
  { id: "text.texts", case: "text.texts" },
  { id: "text.trees", case: "text.trees" },
];

/** The count of rounds of the gate: 3 times the balanced count of its 4 arms. */
export const textRounds = 24;

/** The count of runs in CI that a limit needs. */
export const limitRuns = 5;

/** One run in CI that gives the limit: its id, its job and the bound that the gate printed. */
export interface CostRun {
  readonly run: string;
  readonly job: number;
  readonly cpu: string;
  readonly bound: number;
}

/** This function gives the limit of a list of runs: the worst bound plus the spread of the bounds. Fewer than 5 runs give no limit. */
export function costLimit(runs: readonly CostRun[]): number | null {
  if (runs.length < limitRuns) return null;
  return runLimit(runs.map(({ bound }) => bound), { minimum: limitRuns }).limit;
}

/** This function gives the pairs of two arms of a run, one pair for each round. A round with no time of an arm is an error. */
export function pairsOf(processes: readonly ArmProcess[], a: string, b: string): PairedTime[] {
  const byRound = (arm: string) => new Map(processes.filter((p) => p.arm === arm).map((p) => [p.round, p]));
  const [left, right] = [byRound(a), byRound(b)];
  if (left.size === 0 || left.size !== right.size) throw new Error(`the arms ${a} and ${b} have ${left.size} and ${right.size} rounds`);
  return [...left.values()].map((p) => {
    const other = right.get(p.round);
    if (other === undefined) throw new Error(`the arm ${b} has no time in round ${p.round}`);
    return { case: "labels", round: p.round, first: p.position < other.position ? "a" : "b", a: p.ms, b: other.ms };
  });
}

/** The read of the gate. */
export interface TextCost {
  readonly limit: number | null;
  /** The ratio of the texts over the strings, with its interval. The field `bound` is the value of this run for the limit. */
  readonly texts: CaseLimit;
  /** The ratio of the texts with a tree over the strings. */
  readonly trees: CaseLimit;
  /** The geometric middle of the strings and the texts with a tree, as a ratio over the strings. It is the limit of the first claim. */
  readonly middle: number;
  readonly gate: Gate;
  readonly cases: readonly GateRecordCase[];
}

/**
 * This function reads the times of one run.
 * - The gate is a block when the ratio of the texts over the strings is above the middle. The noise of the two equal arms widens the ratio.
 * - With a limit from runs, the gate is also a block when this ratio is above that limit.
 * - The gate is a no read when the arm with the trees is not slower than the strings, or not above the limit. Such a run cannot see the fault.
 */
export function readTextCost(processes: readonly ArmProcess[], limit: number | null): TextCost {
  const aa = pairsOf(processes, "text.strings", "text.strings#aa");
  // The interval and the bound do not depend on the limit, so a gate with no limit has them too
  const read = (arm: string, most: number) => limitVerdict(pairsOf(processes, "text.strings", arm), aa, { limit: most, aaFrom: "rounds" });
  const texts = read("text.texts", limit ?? 1);
  const trees = read("text.trees", limit ?? 1);
  const [text, tree] = [texts.cases[0]!, trees.cases[0]!];
  const middle = Math.sqrt(tree.ratio);
  const near = read("text.texts", middle);
  // A case with no read has no value in the record
  const row = (id: string, verdict: typeof texts, outcome: CaseLimit["outcome"]): GateRecordCase =>
    outcome === "cannot decide" ? { case: id, outcome } : { ...limitRecordCases(verdict)[0]!, case: id, outcome };
  // The run sees the fault when the arm with the trees goes above the limit, or above the strings with no limit
  const cases = [
    row("text.texts/middle", near, tree.outcome === "beyond" ? near.cases[0]!.outcome : "cannot decide"),
    ...(limit === null ? [] : [row("text.texts", texts, text.outcome)]),
    ...(limit !== null && tree.outcome !== "beyond" ? [row("text.trees", trees, "cannot decide")] : []),
  ];
  return { limit, texts: text, trees: tree, middle, gate: gateOf(cases.map(({ case: id, outcome }) => ({ case: id, outcome: outcome as CaseLimit["outcome"] }))), cases };
}

/** This function starts the run of the gate: a fresh process for each arm and each round. */
export function runTextCost(child: ChildOptions, rounds: number = textRounds): Promise<BenchRecord> {
  return runBench({ module: fileURLToPath(new URL("./cases.ts", import.meta.url)), arms: textArms, rounds, aa: ["text.strings", "text.strings#aa"], child });
}
