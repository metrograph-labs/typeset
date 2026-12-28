import { describe, expect, it } from "vitest";
import { pinnedRows, storeFaults, type StoreAsset } from "./pinned-list.ts";
import { pinnedManifest } from "./pinned.ts";

const manifest = pinnedManifest();
const full: StoreAsset[] = pinnedRows(manifest).map((row) => ({ name: row.asset, size: row.bytes, digest: `sha256:${row.sha256}` }));

describe("pinnedRows", () => {
  it("gives the place in the store and the gates of each file", () => {
    const rows = new Map(pinnedRows(manifest).map((row) => [row.file, row]));
    expect(rows.size).toBe(32);
    expect(rows.get("mhyph.txt")).toMatchObject({ asset: "eeb30474c86b8af3-mhyph.txt", gates: ["hyphen-train", "hyphen-cause"] });
    expect(rows.get("noto-sans.ttf")).toMatchObject({ asset: "bfb7bb691513f12e-noto-sans.ttf", gates: ["fonts", "bench"] });
  });
});

describe("storeFaults", () => {
  it("gives no fault for a store with each file", () => {
    expect(storeFaults(manifest, full)).toEqual([]);
  });

  it("names an absent asset, another size and another digest", () => {
    const [first, second, third, ...rest] = full as [StoreAsset, StoreAsset, StoreAsset, ...StoreAsset[]];
    const faults = storeFaults(manifest, [{ ...second, size: 1 }, { ...third, digest: null }, ...rest]);
    expect(faults).toEqual([
      `${first.name}: the store does not have the asset`,
      `${second.name}: the asset has 1 bytes, not ${second.size}`,
      `${third.name}: the digest of the asset is absent, not ${third.digest}`,
    ]);
  });
});
