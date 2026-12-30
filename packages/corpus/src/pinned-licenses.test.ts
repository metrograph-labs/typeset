import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { pinnedManifest } from "./pinned.ts";

/** This function gives the rows of the table of the licenses in `docs/PINNED.md`: the cells of each row after the head. */
function licenseRows(): string[][] {
  const text = readFileSync(join(import.meta.dirname, "..", "..", "..", "docs", "PINNED.md"), "utf8");
  const [, section = ""] = text.split("\n## The license of each file\n");
  const lines = section.split("\n## ")[0]!.split("\n").filter((line) => line.startsWith("|"));
  return lines.slice(2).map((line) => line.split("|").slice(1, -1).map((cell) => cell.trim()));
}

describe("the table of the licenses", () => {
  // The store is a public release, so a file with no known license cannot go into it.
  it("has one full row for each file of pinned.json, and no other row", () => {
    const rows = licenseRows();
    expect(rows.map(([file]) => file).toSorted()).toEqual(pinnedManifest().files.map((file) => `\`${file.name}\``).toSorted());
    expect(rows.filter((row) => row.length !== 4 || row.includes(""))).toEqual([]);
  });
});
