import { pinnedGates, pinnedManifest } from "@typeset/corpus/pinned";
import { describe, expect, it } from "vitest";
import { extraSource, fileName, fontSources, sequenceSources, sourceUrl } from "./sources.ts";

describe("the font sources and pinned.json", () => {
  it("have the same files, SHA-256 and origins", () => {
    const pins = pinnedManifest().files.filter((file) => pinnedGates.fonts.groups.includes(file.group));
    const sources = [...fontSources, extraSource, ...sequenceSources];
    expect(Object.fromEntries(pins.map((file) => [file.name, [file.sha256, file.url]]))).toEqual(Object.fromEntries(sources.map((source) => [fileName(source.id), [source.sha256, sourceUrl(source)]])));
  });
});
