/**
 * The command `node scripts/kpi.ts`. The build of the site starts it after `vite build`. It writes `kpi.json` into `dist`
 * with the checked writer of `@mark1russell7/site-pages`, then reads the file again through the gate of `src/kpi.ts`.
 * A fault stops the build. The time of each measure is the time of its data, not the time of the build.
 */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { writeKpi } from "@mark1russell7/site-pages";
import { createPrinter } from "@mark1russell7/text/print";
import { KPI_PROJECT, kpiFaults, newestTime, typesetMeasures } from "../src/kpi.ts";
import { readConformance } from "../src/segments.ts";
import { readSnapshot } from "../src/snapshot.ts";

const printer = createPrinter({ out: process.stdout, err: process.stderr });
const site = join(import.meta.dirname, "..");
const repo = join(site, "..", "..");
const git = (...args: string[]): string => execFileSync("git", args, { cwd: repo, encoding: "utf8" }).trim();

/**
 * This function gives the time of the last commit that changed a file of the site, in UTC. In a shallow clone, git gives the
 * time of the oldest commit that it has, which is wrong for an older file. The function then gives no time.
 */
function fileTime(path: string): string | undefined {
  if (git("rev-parse", "--is-shallow-repository") === "true") {
    printer.line(`kpi: the clone is shallow, so the measure of ${path} gets no time`);
    return undefined;
  }
  const time = git("log", "-1", "--format=%cI", "--", join("packages", "site", path));
  if (time === "") throw new Error(`git has no commit of packages/site/${path}, so its data has no time.`);
  return new Date(time).toISOString();
}

const json = (path: string): unknown => JSON.parse(readFileSync(join(site, path), "utf8"));

const measures = typesetMeasures({
  conformance: readConformance(json("data/conformance.json")),
  conformanceAt: fileTime("data/conformance.json"),
  snapshot: readSnapshot(json("data/ci-snapshot.json")),
});
const file = writeKpi(join(site, "dist"), {
  project: KPI_PROJECT,
  at: newestTime(measures),
  commit: process.env["GITHUB_SHA"] ?? git("rev-parse", "HEAD"),
  measures,
});

const faults = kpiFaults(existsSync(file) ? readFileSync(file, "utf8") : undefined);
if (faults.length > 0) {
  for (const fault of faults) printer.error(`kpi: ${fault}`);
  process.exitCode = 1;
} else {
  printer.line(`kpi: wrote ${file}`);
}
