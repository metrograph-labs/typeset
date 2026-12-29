// The pinned files of the en-us training and its cause, from the store into a folder:
// `node packages/conformance/src/hyphen/sources-main.ts --folder <folder>`.
// The workflow `hyphen-sources.yml` keeps the folder in the cache of main. `train-main.ts` and `cause-main.ts` do not need that cache,
// because each one gets its files from the store. When the store does not give a file, the command ends with 1.
import { parseArgs } from "node:util";
import { createPrinter } from "@mark1russell7/text/print";
import { openPinned } from "@typeset/corpus/pinned";

/** The lines of the script for the person who runs it. */
const printer = createPrinter({ out: process.stdout, err: process.stderr });

const { values } = parseArgs({ options: { folder: { type: "string" } } });
if (values.folder === undefined) throw new Error("give --folder");
printer.line((await openPinned("hyphen-cause", values.folder, { title: "Hyphen sources", noRead: "fail" })).line);
