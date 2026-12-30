import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fonts } from "@typeset/corpus";
import { pinnedManifest } from "@typeset/corpus/pinned";
import { describe, expect, it } from "vitest";
import { hyphenFiles, tugboatExceptions, webster1913 } from "./hyphen/sources.ts";

const document = readFileSync(join(import.meta.dirname, "..", "..", "..", "docs", "PINNED.md"), "utf8");

/** The license of each file of a group that has one license. */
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
    expect(new Set(fonts.map((font) => font.license))).toEqual(new Set(["OFL-1.1"]));
  });

  it("comes with the notice that the Unicode License asks for", () => {
    expect(document).toContain("this copyright and permission notice appear");
  });
});
