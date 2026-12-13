/**
 * The download of one set of pinned files into the folder `--folder`. The workflow Pinned files runs it on main and each day, and keeps
 * the folder in the cache of the Actions. A file that the folder has with the correct SHA-256 gets no request.
 */
import { mkdirSync } from "node:fs";
import { parseArgs } from "node:util";
import { pinnedDownloads, type DownloadSet } from "./downloads.ts";
import { pinnedOrExit } from "./pinned.ts";

const { values } = parseArgs({ options: { set: { type: "string" }, folder: { type: "string" } } });
const sets = Object.keys(pinnedDownloads) as DownloadSet[];
const set = sets.find((name) => name === values.set);
if (set === undefined || values.folder === undefined) throw new Error(`give --set (${sets.join(" or ")}) and --folder`);
mkdirSync(values.folder, { recursive: true });
for (const download of pinnedDownloads[set]) {
  const bytes = await pinnedOrExit(values.folder, download.file, download.source);
  console.log(`${download.file}: ${bytes.length} bytes, SHA-256 ${download.source.sha256}`);
}
