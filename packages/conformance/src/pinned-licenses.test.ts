import { readFileSync } from "node:fs";
import { join } from "node:path";
import { pinnedManifest, sha256Of } from "@typeset/corpus/pinned";
import { describe, expect, it } from "vitest";
import { hyphenFiles, tugboatExceptions, webster1913 } from "./hyphen/sources.ts";

const docs = join(import.meta.dirname, "..", "..", "..", "docs");
const document = readFileSync(join(docs, "PINNED.md"), "utf8");

/** The groups with one license. A file with another license needs another group. */
const groupLicenses: Readonly<Record<string, string>> = { unicode: "Unicode License v3", fonts: "SIL Open Font License 1.1" };

/** This function gives the license of the word list of a language. */
function listLicense(language: string): string {
  return hyphenFiles.find((file) => file.language === language)!.list.license;
}

/** The license of each other file, from the sources of the gates. */
const fileLicenses = new Map<string, string>([
  ...hyphenFiles.map((file): [string, string] => [file.name, file.license]),
  ["Lexique383.tsv", listLicense("fr")],
  ["mhyph.txt", listLicense("en-us")],
  ["ushyphex.tex", tugboatExceptions.license],
  ["webster-1913.txt", webster1913.license],
]);

/** This function gives the rows of the table of the licenses: the cells of each row after the head. */
function licenseRows(): string[][] {
  const [, section = ""] = document.split("\n## The license of each file\n");
  const lines = section.split("\n## ")[0]!.split("\n").filter((line) => line.startsWith("|"));
  return lines.slice(2).map((line) => line.split("|").slice(1, -1).map((cell) => cell.trim()));
}

// The store is a public release, so a file with no known license cannot go into it.
describe("the table of the licenses in docs/PINNED.md", () => {
  it("has the license of the sources for each file of pinned.json, and no other row", () => {
    const expected = pinnedManifest().files.map((file) => [`\`${file.name}\``, groupLicenses[file.group] ?? fileLicenses.get(file.name)]);
    expect(licenseRows().map(([file, , license]) => [file, license])).toEqual(expected);
    expect(licenseRows().filter((row) => row.length !== 4 || row.includes(""))).toEqual([]);
  });

  // The Unicode License and the Open Font License ask for their full text with the copies.
  it.each([
    ["Unicode-3.0.txt", "1a27f318567ae4758c95ab476f15a9c0e4a8d0bf3a43cda426a1cd6d73d6aeea"],
    ["OFL-1.1.txt", "1d361a8f8e8ce6e68457dcd93fb56e162e6baa3bbb7e7573a290d44399f6b57e"],
  ])("comes with the full text of %s", (name, sha256) => {
    expect(document).toContain(`docs/licenses/${name}`);
    expect(sha256Of(readFileSync(join(docs, "licenses", name)))).toBe(sha256);
  });
});
