import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/** The folder of the source files of the package. */
const folder = dirname(fileURLToPath(import.meta.url));

/** This function gives the relative modules that the entry reaches through its imports and exports. */
function reached(entry: string): string[] {
  const found = new Set<string>([entry]);
  const queue = [entry];
  for (let file = queue.pop(); file !== undefined; file = queue.pop()) {
    const text = readFileSync(join(folder, file), "utf8");
    for (const match of text.matchAll(/^(?:import|export)\s(?!type\s)[^;]*?from\s+"\.\/([^"]+)"/gm)) {
      const next = match[1]!;
      if (!found.has(next)) {
        found.add(next);
        queue.push(next);
      }
    }
  }
  return [...found].sort();
}

/** This function gives the top-level lines of a module that read the global `process`. A line at column 0 is top level. */
function topLevelProcess(file: string): string[] {
  return readFileSync(join(folder, file), "utf8")
    .split("\n")
    .filter((line) => /^\S/.test(line) && !line.startsWith("if (import.meta.main)") && /\bprocess\./.test(line));
}

// The site imports the package in a browser, and a browser has no `process`. A read of it at load stops the whole page.
describe("the load of the package in a browser", () => {
  it("reads no process at the top level of a module that the index reaches", () => {
    const modules = reached("index.ts");
    expect(modules).toContain("score.ts");
    expect(modules).toContain("stack-gate.ts");
    const reads: Record<string, string[]> = {};
    for (const file of modules) {
      const lines = topLevelProcess(file);
      if (lines.length > 0) reads[file] = lines;
    }
    expect(reads).toEqual({});
  });
});
