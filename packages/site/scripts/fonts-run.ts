/**
 * The command `node scripts/fonts-run.ts`. It writes `data/ci-snapshot.json` from the newest passed run of `fonts.yml` on `main`.
 * It uses `gh`, so it needs a token in `GITHUB_TOKEN` or a login. With no newer run it keeps the file and prints a warning for each fault.
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createPrinter } from "@mark1russell7/text/print";
import { freshSnapshot, snapshotText, type RunSource } from "../src/fonts-run.ts";
import { readSnapshot } from "../src/snapshot.ts";
import { repository } from "../src/stamps.ts";

/** The lines of the script for the person who runs it. */
const printer = createPrinter({ out: process.stdout, err: process.stderr });
const snapshotFile = join(import.meta.dirname, "..", "data", "ci-snapshot.json");

/** This function runs a command with no shell and gives its output. A command that does not end in two minutes is a fault. */
function output(command: string, args: readonly string[]): string {
  return execFileSync(command, args, { cwd: import.meta.dirname, encoding: "utf8", timeout: 120_000, maxBuffer: 1 << 26, stdio: ["ignore", "pipe", "pipe"] });
}

const source: RunSource = {
  list: () =>
    JSON.parse(output("gh", ["run", "list", "-R", repository, "--workflow", "fonts.yml", "--branch", "main", "--status", "success", "--limit", "10", "--json", "databaseId,headSha,startedAt,event"])) as unknown,
  files: (id) => {
    const folder = mkdtempSync(join(tmpdir(), "typeset-fonts-run-"));
    try {
      output("gh", ["run", "download", String(id), "-R", repository, "--pattern", "font-widths-*", "-D", folder]);
      return readdirSync(folder).map((name) => JSON.parse(readFileSync(join(folder, name, "font-widths.json"), "utf8")) as unknown);
    } finally {
      rmSync(folder, { recursive: true, force: true });
    }
  },
  version: (sha) => (JSON.parse(output("git", ["show", `${sha}:packages/typeset/package.json`])) as { version: string }).version,
};

const { snapshot, changed, warnings } = freshSnapshot(readSnapshot(JSON.parse(readFileSync(snapshotFile, "utf8"))), source);
// The form of a warning of GitHub Actions: the run shows it on its summary page
for (const warning of warnings) printer.line(`::warning title=Site data::${warning.replaceAll("\n", " ")}`);
if (changed) writeFileSync(snapshotFile, snapshotText(snapshot));
printer.line(`${changed ? "wrote" : "kept"} the snapshot of the fonts run ${snapshot.run.id} of ${snapshot.run.time}, with ${snapshot.arms.length} arms`);
