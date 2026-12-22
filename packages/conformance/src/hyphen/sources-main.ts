// The fetch of the pinned files of the en-us training and its cause into a folder:
// `node packages/conformance/src/hyphen/sources-main.ts --folder <folder>`.
// Each file has the name that `train-main.ts` and `cause-main.ts` give it, so their `pinnedReader` reads it from the folder.
// The workflow `hyphen-sources.yml` keeps the folder in the cache of main. The jobs of `hyphen-train.yml` restore it, so a
// pull request does not fetch the files from their hosts. When no host gives a file, the command ends with 1. So the workflow does
// not save a folder with a missing file.
import { mkdirSync } from "node:fs";
import { parseArgs } from "node:util";
import { pinnedReader } from "../pinned.ts";
import { hyphenFiles, tugboatExceptions, webster1913, type WordList } from "./sources.ts";
import { createPrinter } from "@mark1russell7/text/print";

/** The lines of the script for the person who runs it. */
const printer = createPrinter({ out: process.stdout, err: process.stderr });

const { values } = parseArgs({ options: { folder: { type: "string" } } });
if (values.folder === undefined) throw new Error("give --folder");
const folder = values.folder;
mkdirSync(folder, { recursive: true });

const moby = hyphenFiles.find((file) => file.language === "en-us")?.list;
if (moby === undefined) throw new Error("sources.ts has no word list for en-us");
const files: readonly (readonly [string, WordList])[] = [
  ["mhyph.txt", moby],
  ["ushyphex.tex", tugboatExceptions],
  ["webster-1913.txt", webster1913],
];
const read = pinnedReader(folder, { title: "Hyphen sources", gate: false });
for (const [name, list] of files) {
  const bytes = await read(name, list);
  printer.line(`${name}: ${String(bytes.length)} bytes, SHA-256 ${list.sha256}`);
}
