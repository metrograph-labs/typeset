/**
 * The pinned files that the commands of the package download, in one set for each folder of a job. The workflow Pinned files keeps
 * each set in the cache of the Actions, and the jobs read the cache first. A file that the cache does not have comes from its sources.
 */
import { referenceRules } from "./hyphen/classes.ts";
import { hyphenFiles, hyphenUrl, trainDownloads } from "./hyphen/sources.ts";
import type { PinnedSource } from "./pinned.ts";
import { fileName, fileUrl, propertyFiles, testFiles } from "./sources.ts";

/** A pinned file of a set: its name in the folder of the job, and its sources. */
export interface PinnedDownload {
  readonly file: string;
  readonly source: PinnedSource;
}

/** The names of the sets. Each set is the folder of a job: `$RUNNER_TEMP/<set>`. */
export type DownloadSet = "unicode" | "hyphen";

/**
 * The files of each set. `unicode` is the folder of the command conformance (`main.ts`): the files of the Unicode Character Database,
 * the pattern files of hyphens and the reference lists. `hyphen` is the folder of the jobs Train en-us and Cause en-us.
 */
export const pinnedDownloads: Readonly<Record<DownloadSet, readonly PinnedDownload[]>> = {
  unicode: [
    ...[...Object.values(propertyFiles), ...Object.values(testFiles)].map((file) => ({ file: fileName(file), source: { url: fileUrl(file), sha256: file.sha256 } })),
    ...hyphenFiles.map((file) => ({ file: file.name, source: { url: hyphenUrl(file), sha256: file.sha256 } })),
    ...Object.values(referenceRules).map((rules) => ({ file: rules.list.name, source: rules.list })),
  ],
  hyphen: Object.values(trainDownloads).map(({ file, list }) => ({ file, source: list })),
};
