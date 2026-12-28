/**
 * The command `pnpm pinned`. It lists each file of `pinned.json`: its place in the store, its SHA-256, its size and the jobs that read it.
 *
 * With `--assets <file>`, it compares the manifest with the store. The file holds the output of
 * `gh release view pinned-files --json assets`. The command ends with 1 when an asset is absent or has another size or SHA-256.
 */
import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { createPrinter } from "@mark1russell7/text/print";
import { pinnedAsset } from "@mark1russell7/rigor-bench/pinned";
import { gatesOf, pinnedGates, pinnedManifest, type PinnedGate, type PinnedManifest } from "./pinned.ts";

/** The fields of an asset that the comparison reads. */
export interface StoreAsset {
  readonly name: string;
  readonly size: number;
  /** The digest from GitHub: `sha256:` and 64 hexadecimal digits. */
  readonly digest?: string | null;
}

/** This function gives one row for each file of the manifest. */
export function pinnedRows(manifest: PinnedManifest): { readonly file: string; readonly asset: string; readonly sha256: string; readonly bytes: number; readonly gates: readonly PinnedGate[] }[] {
  return manifest.files.map((file) => ({ file: file.name, asset: pinnedAsset(file), sha256: file.sha256, bytes: file.bytes, gates: gatesOf(file) }));
}

/** This function gives each fault of the store: a file with no asset, or an asset with another size or SHA-256. */
export function storeFaults(manifest: PinnedManifest, assets: readonly StoreAsset[]): string[] {
  const held = new Map(assets.map((asset) => [asset.name, asset]));
  return manifest.files.flatMap((file) => {
    const name = pinnedAsset(file);
    const asset = held.get(name);
    if (asset === undefined) return [`${name}: the store does not have the asset`];
    const faults: string[] = [];
    if (asset.size !== file.bytes) faults.push(`${name}: the asset has ${asset.size} bytes, not ${file.bytes}`);
    if (asset.digest !== `sha256:${file.sha256}`) faults.push(`${name}: the digest of the asset is ${asset.digest ?? "absent"}, not sha256:${file.sha256}`);
    return faults;
  });
}

function main(): void {
  const printer = createPrinter({ out: process.stdout, err: process.stderr });
  const { values } = parseArgs({ options: { assets: { type: "string" } } });
  const manifest = pinnedManifest();
  for (const row of pinnedRows(manifest)) printer.line(`${row.file}  ${row.bytes} bytes  ${row.gates.map((gate) => pinnedGates[gate].job).join("; ")}\n  ${row.asset}  sha256 ${row.sha256}`);
  if (values.assets === undefined) return;
  const { assets } = JSON.parse(readFileSync(values.assets, "utf8")) as { readonly assets: readonly StoreAsset[] };
  const faults = storeFaults(manifest, assets);
  const absent = new Set(faults.map((fault) => fault.slice(0, fault.indexOf(":"))));
  printer.line(`The store ${manifest.store} holds ${manifest.files.length - absent.size} of the ${manifest.files.length} files.`);
  for (const fault of faults) printer.line(fault);
  if (faults.length > 0) process.exitCode = 1;
}

if (import.meta.main) main();
