import { pinnedGates, pinnedManifest, type PinnedGate } from "@typeset/corpus/pinned";
import { describe, expect, it } from "vitest";
import { referenceRules } from "./hyphen/classes.ts";
import { hyphenFiles, hyphenUrl, tugboatExceptions, webster1913 } from "./hyphen/sources.ts";
import { fileUrl, nameOf, propertyFiles, testFiles } from "./sources.ts";

/** This function gives the pins of a gate in `pinned.json`: the SHA-256 of each file by its name. */
const pinsOf = (gate: PinnedGate): Record<string, string> => Object.fromEntries(pinnedManifest().files.filter((file) => pinnedGates[gate].groups.includes(file.group)).map((file) => [file.name, file.sha256]));

/** This function gives the origin of a file in `pinned.json`. */
const urlOf = (name: string): string | undefined => pinnedManifest().files.find((file) => file.name === name)?.url;

const unicode = [...Object.values(propertyFiles), ...Object.values(testFiles)];
const references = Object.values(referenceRules).map((rules) => rules.list);
const moby = hyphenFiles.find((file) => file.language === "en-us")!.list;

// The sources hold the origin and the license of each file for the records. These tests keep the two lists the same.
describe("the sources of the gates and pinned.json", () => {
  it("have the same files for the Unicode conformance", () => {
    const sources = [...unicode.map((file) => [nameOf(file), file.sha256]), ...hyphenFiles.map((file) => [file.name, file.sha256]), ...references.map((file) => [file.name, file.sha256])];
    expect(pinsOf("conformance")).toEqual(Object.fromEntries(sources));
  });

  it("have the same files for the training of en-us and its cause", () => {
    const lists = { "mhyph.txt": moby.sha256, "ushyphex.tex": tugboatExceptions.sha256 };
    expect(pinsOf("hyphen-train")).toEqual(lists);
    expect(pinsOf("hyphen-cause")).toEqual({ ...lists, "webster-1913.txt": webster1913.sha256 });
  });

  it("have the same origin for each file with one place", () => {
    for (const file of unicode) expect(urlOf(nameOf(file))).toBe(fileUrl(file));
    for (const file of hyphenFiles) expect(urlOf(file.name)).toBe(hyphenUrl(file));
    for (const file of references) expect(urlOf(file.name)).toBe(file.url);
  });
});
