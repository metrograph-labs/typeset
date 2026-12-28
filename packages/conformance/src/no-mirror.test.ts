import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

const packages = join(import.meta.dirname, "..", "..");
const store = "https://github.com/metrograph-labs/typeset/releases/download/pinned-files/";

/**
 * Each command that reads a pinned file for a gate, with the first file that it needs. The store of the test is empty, so a command
 * stops at that file. `fetch.ts` gives the fonts to the gates Fonts and Bench.
 */
const commands: readonly { readonly name: string; readonly script: string; readonly args: (folder: string) => readonly string[]; readonly first: string }[] = [
  { name: "Unicode conformance", script: "conformance/src/main.ts", args: (folder) => ["--folder", folder], first: "e6a18fa91f8f6a6f-LineBreak.txt" },
  { name: "Train en-us", script: "conformance/src/hyphen/train-main.ts", args: (folder) => ["--folder", folder, "--patgen", "patgen"], first: "eeb30474c86b8af3-mhyph.txt" },
  { name: "Cause en-us", script: "conformance/src/hyphen/cause-main.ts", args: (folder) => ["--folder", folder], first: "eeb30474c86b8af3-mhyph.txt" },
  { name: "Hyphen sources", script: "conformance/src/hyphen/sources-main.ts", args: (folder) => ["--folder", folder], first: "eeb30474c86b8af3-mhyph.txt" },
  { name: "Fonts and Bench", script: "widths/src/fetch.ts", args: (folder) => [folder], first: "bfb7bb691513f12e-noto-sans.ttf" },
];

/** This module replaces `fetch`: it keeps each URL in a file, the store answers 404, and each other host is out of reach. */
const offline = `data:text/javascript,${encodeURIComponent(`
import { appendFileSync } from "node:fs";
globalThis.fetch = async (url) => {
  appendFileSync(process.env.ASKED, String(url) + "\\n");
  if (String(url).startsWith(${JSON.stringify(store)})) return new Response("", { status: 404, statusText: "Not Found" });
  throw new TypeError("the test puts this host out of reach");
};
`)}`;

describe("a command of a gate with each mirror out of reach", () => {
  let folder = "";
  beforeEach(() => void (folder = mkdtempSync(join(tmpdir(), "no-mirror-"))));
  afterEach(() => rmSync(folder, { recursive: true, force: true }));

  it.each(commands)("$name asks only the store, and it fails when the store does not have the file", { timeout: 120_000 }, ({ script, args, first }) => {
    const asked = join(folder, "asked.txt");
    const { GITHUB_STEP_SUMMARY: _summary, GITHUB_OUTPUT: _output, ...env } = process.env;
    const run = spawnSync(process.execPath, ["--import", offline, join(packages, script), ...args(join(folder, "files"))], { encoding: "utf8", env: { ...env, ASKED: asked } });
    const urls = existsSync(asked) ? readFileSync(asked, "utf8").trim().split("\n") : [];
    expect(urls.filter((url) => !url.startsWith(store))).toEqual([]);
    expect(urls[0]).toBe(`${store}${first}`);
    expect(run.status).toBe(1);
    expect(`${run.stdout}${run.stderr}`).toContain(first);
  });
});
