/**
 * The command `pnpm bench`. It starts each case of `cases/index.ts` with an A/A pair and writes the record as JSON.
 * The option `--arms` gives a list of arm ids, separated by commas. Then the bench starts only those arms.
 * Timing runs belong in CI (the workflow `bench.yml`), not on a shared machine.
 */
import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { balancedRounds, gateLine, gateRecord, gateRunPlace, jobModels, writeGateLine, writeGateRecord } from "@mark1russell7/rigor-bench";
import { aa, fontFixtures, fontFolder, pickArms } from "./cases/index.ts";
import { aaLevel, runBench } from "./harness.ts";
import { costLimit, readTextCost, runTextCost, type CostRun } from "./text-cost/gate.ts";

const { values } = parseArgs({
  options: {
    rounds: { type: "string" },
    arms: { type: "string", default: "" },
    samples: { type: "string", default: "15" },
    "min-sample-ms": { type: "string", default: "5" },
    "warmup-ms": { type: "string", default: "300" },
    out: { type: "string", default: "bench-records.json" },
    label: { type: "string", default: "" },
  },
});

// The measurer cases read the pinned fonts. The harness checks the SHA-256 of each file before the first process.
const folder = process.env[fontFolder];
if (folder === undefined || folder === "") throw new Error(`the bench needs the pinned fonts in the folder of the variable ${fontFolder}`);

// An empty list gives all arms. The default count of rounds is balanced for the arms of the run: 2 times their count.
const arms = pickArms(values.arms.split(",").map((id) => id.trim()).filter((id) => id !== ""));
const rounds = values.rounds === undefined ? balancedRounds(arms.length) : Number(values.rounds);

const us = (ms: number): string => (ms * 1e3).toFixed(1);
const ratio = (r: { ratio: number; low: number; high: number }): string => `${r.ratio.toFixed(4)} [${r.low.toFixed(4)}, ${r.high.toFixed(4)}]`;

const child = { samples: Number(values.samples), minSampleMs: Number(values["min-sample-ms"]), warmupMs: Number(values["warmup-ms"]) };

// The gate of the text cost has its own run of 4 arms. It starts first, so a fault of it stops the bench after one minute.
const { runs } = JSON.parse(readFileSync(new URL("./text-cost/runs.json", import.meta.url), "utf8")) as { runs: readonly CostRun[] };
const textRun = await runTextCost(child);
const textCost = readTextCost(textRun.processes, costLimit(runs));

const record = await runBench({
  module: fileURLToPath(new URL("./cases/index.ts", import.meta.url)),
  arms,
  rounds,
  aa: [...aa],
  child,
  fixtures: { folder, files: fontFixtures },
  onProcess: (p) => console.log(`round ${p.round} #${p.position} ${p.arm}: ${us(p.ms)} us (batch ${p.batch})`),
});

// A count of rounds that is not a multiple of the balanced count puts some arms at some positions more often. Then the A/A pair can show a bias of order.
for (const warning of record.warnings) console.warn(`warning: ${warning}`);

writeFileSync(values.out, JSON.stringify({ ...record, textCost: { ...textCost, run: textRun } }, null, 2) + "\n");
console.log(`\n${record.environment.cpu}, ${record.environment.node}, ${record.environment.mode}`);
for (const [arm, s] of Object.entries(record.arms)) {
  console.log(`${arm}: median ${us(s.median)} us, p90 / p10 ${s.spread.toFixed(4)}, process spread ${(s.processSpread * 100).toFixed(1)} % over ${s.processes} processes`);
}
if (record.aa !== undefined) {
  const { orders } = record.aa;
  console.log(`A/A ${record.aa.arms[1]} / ${record.aa.arms[0]}: ${ratio(orders.all)}`);
  if (orders.aFirst !== undefined) console.log(`  ${record.aa.arms[0]} first: ${ratio(orders.aFirst)} over ${orders.aFirst.rounds} rounds`);
  if (orders.bFirst !== undefined) console.log(`  ${record.aa.arms[1]} first: ${ratio(orders.bFirst)} over ${orders.bFirst.rounds} rounds`);
}
const span = (c: { ratio: number; floor: number; bound: number }): string => `${c.ratio.toFixed(4)} [${c.floor.toFixed(4)}, ${c.bound.toFixed(4)}]`;
const costLines = [
  `2,000 labels as Text over plain strings: ${span(textCost.texts)}, limit ${textCost.limit ?? `none, it needs 5 runs in CI and ${runs.length} are in text-cost/runs.json`}`,
  `2,000 labels as Text with a tree over plain strings: ${span(textCost.trees)}`,
  `The middle of the plain strings and the Text with a tree: ${textCost.middle.toFixed(4)}. It is the limit of this run`,
  `The gate of the text cost: ${textCost.gate.outcome}. ${textCost.gate.reason}`,
];
for (const line of costLines) console.log(line);
console.log(`wrote ${values.out}`);

// In GitHub Actions, the job summary gets a table of the arms.
const summary = process.env["GITHUB_STEP_SUMMARY"];
if (summary !== undefined && summary !== "") {
  const lines = [
    `### Bench, ${record.config.arms.length} arms, ${record.config.rounds} rounds${values.label === "" ? "" : `, prediction ${values.label}`}`,
    "",
    `CPU: ${record.environment.cpu}, Node ${record.environment.node}`,
    "",
    "| Arm | Median (us) | Process spread | p90 / p10 | Processes |",
    "|---|---|---|---|---|",
    ...Object.entries(record.arms).map(([arm, s]) => `| ${arm} | ${us(s.median)} | ${(s.processSpread * 100).toFixed(1)} % | ${s.spread.toFixed(4)} | ${s.processes} |`),
  ];
  if (record.aa !== undefined) lines.push("", `A/A (${record.aa.arms[1]} / ${record.aa.arms[0]}): ${ratio(record.aa.orders.all)}, ${aaLevel * 100} % interval`);
  lines.push("", ...costLines.map((line) => `- ${line}`));
  appendFileSync(summary, `${lines.join("\n")}\n`);
}

// The arms of the list have no limit, so the bench reads no case of them. A green check is not a pass: the warning of `writeGateLine` puts the
// no-read of each arm on the check line and in the step summary.
const reads = Object.keys(record.arms).map((arm) => ({ case: arm, outcome: "no read" }));
writeGateLine(
  gateLine(reads, {
    title: "Bench",
    reason: `these arms have no limit, so they give no verdict (${record.config.rounds} rounds)`,
    models: jobModels([{ cpu: record.environment.cpu }]),
  }),
);

// The gate of the text cost. A block fails the bench, also with no limit from runs: a text must be nearer to a string than to a text with a tree.
const costTitle = "Cost of 2,000 short texts";
writeGateLine(
  gateLine(textCost.cases, {
    title: costTitle,
    enforced: textCost.gate.outcome === "block",
    reason: textCost.gate.reason,
    models: jobModels([{ cpu: textRun.environment.cpu }]),
  }),
);
writeGateRecord(gateRecord({ gate: "text-cost", title: costTitle, enforced: true, at: new Date(), ...gateRunPlace(process.env), cases: textCost.cases }));
if (textCost.gate.outcome === "block") process.exitCode = 1;
