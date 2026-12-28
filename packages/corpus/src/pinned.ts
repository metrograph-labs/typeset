/**
 * The pinned files of the gates: the one reader for all gates. The manifest `pinned.json` at the root of the repository names each file
 * by its SHA-256. The store is a release of this repository, with one asset for each file.
 *
 * A gate opens its files with `openPinned`. The files come from a folder, or from the store. The reader asks no mirror, so a mirror
 * that is down cannot change the result of a gate. `docs/PINNED.md` tells the rule.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { gateLine, writeGateLine, type GateLineOutputs } from "@mark1russell7/rigor-bench";
import { pinnedAsset, pinnedGroups, readPinnedManifest, restorePinned, type PinnedFile, type PinnedManifest, type PinnedStore } from "@mark1russell7/rigor-bench/pinned";
import { downloadPinned, isNoRead, pinnedClient, sha256Of, type NoRead, type PinnedClient } from "polite-crawler/pinned";

export { sha256Of };
export type { PinnedClient, PinnedFile, PinnedManifest };

/** The time limit of one request and its body, in milliseconds. It is much less than the 10 minutes of the shortest job. */
const requestLimitMs = 60_000;

/** A gate that reads pinned files. */
export type PinnedGate = "conformance" | "hyphen-train" | "hyphen-cause" | "fonts" | "bench";

/** The place of a gate in CI, and the groups of `pinned.json` that it reads. */
export interface GateFiles {
  /** The workflow and the job of the gate. */
  readonly job: string;
  readonly groups: readonly string[];
}

/** The files of each gate. A gate can read only the files of its groups. */
export const pinnedGates: Readonly<Record<PinnedGate, GateFiles>> = {
  conformance: { job: "CI, conformance", groups: ["unicode", "patterns", "lexique"] },
  "hyphen-train": { job: "Hyphen train, train", groups: ["en-us-lists"] },
  "hyphen-cause": { job: "Hyphen train, cause", groups: ["en-us-lists", "webster"] },
  fonts: { job: "Fonts, widths", groups: ["fonts"] },
  bench: { job: "Bench, bench", groups: ["fonts"] },
};

/** This function reads the manifest of the repository. */
export function pinnedManifest(): PinnedManifest {
  return readPinnedManifest(readFileSync(join(import.meta.dirname, "..", "..", "..", "pinned.json"), "utf8"));
}

/** This function gives the URL of the asset of a file in the store. The release is public, so a request needs no token. */
export function assetUrl(manifest: PinnedManifest, file: Pick<PinnedFile, "name" | "sha256">): string {
  return `https://github.com/${manifest.repository}/releases/download/${manifest.store}/${pinnedAsset(file)}`;
}

/** This function gives the names of the gates that read a file, from its group. */
export function gatesOf(file: Pick<PinnedFile, "group">): PinnedGate[] {
  return (Object.keys(pinnedGates) as PinnedGate[]).filter((gate) => pinnedGates[gate].groups.includes(file.group));
}

/**
 * This function gives the client of the store. It sends one request at a time to a host, and it waits after an error or a request to wait.
 * It has no rest between two correct answers, because the store is a release of this repository and not the server of another project.
 */
export function storeClient(): PinnedClient {
  const client = pinnedClient({ userAgent: "typeset-gates/0.1 (+https://github.com/metrograph-labs/typeset)", timeoutMs: requestLimitMs });
  return { ...client, pace: { ...client.pace, policy: { apiIntervalMs: 0 } } };
}

/** This function gives the store of the manifest for a gate: it only reads. The command `rigor-pinned refresh` fills the store. */
export function releaseStore(manifest: PinnedManifest, client: PinnedClient): PinnedStore {
  const files = new Map(manifest.files.map((file) => [pinnedAsset(file), file]));
  const refuse = async (): Promise<never> => {
    throw new Error("a gate only reads the store of the pinned files");
  };
  return {
    assets: refuse,
    upload: refuse,
    download: async (assets, folder) => {
      for (const asset of assets) {
        const file = files.get(asset);
        if (file === undefined) throw new Error(`${asset} is not an asset of pinned.json`);
        await writeFile(join(folder, asset), await downloadPinned(client, file.name, { url: assetUrl(manifest, file), sha256: file.sha256 }));
      }
    },
  };
}

/** The options of `openPinned`. */
export interface OpenOptions {
  /** The name of the gate, for the check line. */
  readonly title: string;
  /**
   * The result of a store that gives no answer. With `warn`, the command ends with 0 and the warning "no read", because the fault is not
   * in the change. With `fail`, the command ends with 1.
   */
  readonly noRead: "warn" | "fail";
  /** The file for the record of a no read. The upload of the job then has a file, and the file tells that there is no score. */
  readonly record?: string | undefined;
  /** The manifest of the files. The default is the manifest of the repository. */
  readonly manifest?: PinnedManifest;
  /** The client of the downloads. The default is `storeClient`. */
  readonly client?: PinnedClient;
  /** This function ends the command. The default is `process.exit`. */
  readonly exit?: (code: number) => never;
  /** The outputs of the check line. The default is the standard output and the step summary. */
  readonly outputs?: GateLineOutputs;
}

/** The pinned files of a gate, after the check of each SHA-256. */
export interface PinnedFiles {
  /** This function gives the bytes of a file. It refuses a file that is not in the groups of the gate, and bytes that changed. */
  readonly read: (name: string) => Buffer;
  /** The names of the files that came from the store. Each other file was in the folder. */
  readonly restored: readonly string[];
  /** One line for the log of the job: the count of the files, their sources, their size and the time. */
  readonly line: string;
}

/**
 * This function tells if a no read is a fault of the pin. When the store gives other bytes, or tells that it has no such asset, a new run
 * cannot help. So a file that is not in the store does not pass as a store that is down.
 */
export function isPinFault(error: NoRead): boolean {
  return /^(?:the SHA-256 is |404\b|410\b)/u.test(error.tries.at(-1)?.result ?? "");
}

/**
 * This function reports a no read and gives the exit code. The check line is an error for a code of 1, and a warning for a code of 0.
 */
export function reportNoRead(error: NoRead, options: OpenOptions): 0 | 1 {
  const code = options.noRead === "warn" && !isPinFault(error) ? 0 : 1;
  const reason = error.tries.map((one) => `${one.url}: ${one.result}`).join("; ");
  writeGateLine(gateLine([{ case: error.file, outcome: "no read" }], { title: options.title, enforced: code === 1, reason }), options.outputs);
  if (options.record !== undefined) {
    mkdirSync(dirname(options.record), { recursive: true });
    writeFileSync(options.record, `${JSON.stringify({ schema: "typeset-no-read/1", title: options.title, file: error.file, tries: error.tries }, null, 2)}\n`);
  }
  return code;
}

/**
 * This function opens the pinned files of a gate. A file with the correct bytes in `folder` stays. Each other file comes from the store,
 * and the folder keeps it. When the store does not give a file, the function reports the no read and ends the command.
 */
export async function openPinned(gate: PinnedGate, folder: string, options: OpenOptions): Promise<PinnedFiles> {
  const manifest = options.manifest ?? pinnedManifest();
  const { groups } = pinnedGates[gate];
  const files = new Map(pinnedGroups(manifest, groups).map((file) => [file.name, file]));
  const started = performance.now();
  try {
    const { restored } = await restorePinned(manifest, groups, folder, releaseStore(manifest, options.client ?? storeClient()));
    const megabytes = [...files.values()].reduce((sum, file) => sum + file.bytes, 0) / 1e6;
    return {
      read: (name) => {
        const file = files.get(name);
        if (file === undefined) throw new RangeError(`${name} is not a pinned file of the gate ${gate}`);
        const bytes = readFileSync(join(folder, name));
        if (sha256Of(bytes) !== file.sha256) throw new Error(`${name} changed after the check of its SHA-256`);
        return bytes;
      },
      restored,
      line: `${options.title}: ${files.size} pinned files are correct. ${restored.length} came from the store ${manifest.store}, and ${files.size - restored.length} from the folder. ${megabytes.toFixed(1)} MB in ${((performance.now() - started) / 1000).toFixed(1)} s.`,
    };
  } catch (error) {
    if (!isNoRead(error)) throw error;
    return (options.exit ?? ((code: number): never => process.exit(code)))(reportNoRead(error, options));
  }
}
