/**
 * The command `node src/fetch.ts <folder>`. It puts the font files of the corpus, the extra font and the fonts of the sequence list into
 * the folder. The files come from the store of the pinned files, not from `google/fonts`. A file that is there with the correct
 * SHA-256 stays. When the store does not give a file, the command ends with 1.
 */
import { createPrinter } from "@mark1russell7/text/print";
import { openPinned } from "@typeset/corpus/pinned";

/** The lines of the script for the person who runs it. */
const printer = createPrinter({ out: process.stdout, err: process.stderr });

async function main(): Promise<void> {
  const folder = process.argv[2];
  if (folder === undefined) throw new Error("give the folder of the fonts");
  printer.line((await openPinned("fonts", folder, { title: "Pinned fonts", noRead: "fail" })).line);
}

if (import.meta.main) await main();
