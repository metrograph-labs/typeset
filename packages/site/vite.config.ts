import { readFileSync } from "node:fs";
import { siteStamps } from "@mark1russell7/site-pages/vite";
import { defineConfig } from "vite";
import { readSnapshot } from "./src/snapshot.ts";
import { siteDataStamps } from "./src/stamps.ts";

// The Pages workflow sets SITE_BASE to "/typeset". A local build uses the root.
const env = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {};
const base = env["SITE_BASE"] ? `${env["SITE_BASE"].replace(/\/$/, "")}/` : "/";

export default defineConfig({
  base,
  build: { target: "es2022" },
  // The page and the freshness gate read one record: the run of the snapshot of this build
  plugins: [siteStamps(() => siteDataStamps(readSnapshot(JSON.parse(readFileSync(new URL("data/ci-snapshot.json", import.meta.url), "utf8"))).run))],
});
