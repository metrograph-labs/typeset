/**
 * The data stamp of the page: the fonts run that gives the numbers of the CI platforms, and the age limit of these numbers.
 * The build puts the stamp in the page and in `data-stamps.json`, and the freshness gate of the site config reads that file.
 */
import type { DataStamps } from "@mark1russell7/site-pages";
import type { RunInfo } from "./snapshot.ts";

/** The repository of the fonts runs. */
export const repository = "metrograph-labs/typeset";

/** The largest age of the snapshot in days: two periods of the weekly fonts run, so one failed run does not stop a deployment. */
export const snapshotLimitDays = 14;

/** This function gives the data stamps of the site: one stamp for the home page, from the run of the snapshot. */
export function siteDataStamps(run: RunInfo): DataStamps {
  return {
    schema: "data-stamp/1",
    pages: [
      {
        page: "index.html",
        runs: [
          {
            id: String(run.id),
            url: `https://github.com/${repository}/actions/runs/${run.id}`,
            date: run.time,
            engines: { "@mark1russell7/typeset": run.version },
            commit: run.sha,
          },
        ],
        limit: {
          days: snapshotLimitDays,
          reason: "The fonts run on four platforms is weekly, and a second week lets one run fail.",
          workflow: ".github/workflows/fonts.yml",
        },
      },
    ],
  };
}
