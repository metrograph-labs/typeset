# @typeset/site

This package is the GitHub Pages site of typeset: [metrograph-labs.github.io/typeset](https://metrograph-labs.github.io/typeset/). The workflow `pages.yml` builds and deploys it.

- **Lab:** The page downloads a font of the corpus and loads it as a `FontFace`. It measures your text with canvas `measureText` and with `measureWidth`.
- **Justified lines:** The page breaks your text with total fit and the hyphen patterns of `en-us`, `de` or `fr`. It shows the adjustment ratio of each line next to greedy. A table gives the record of each language set. The patterns of a language load only when you select it.
- **Sweep:** The page measures the CI corpus in your browser and shows the error for each font and script.
- **Breakers:** The page shows the record of the line breakers with the explorer of `@mark1russell7/site-pages`.
- **CI platforms:** The page shows the summaries of one fonts run, for the four arms side by side.

## The snapshot of the CI data

The file `data/ci-snapshot.json` keeps the summaries of each arm of one run of `fonts.yml` on `main`. It has no records.

The site config `.github/site.json` starts the command `node packages/site/scripts/fonts-run.ts` before each build. The command finds the newest passed run on `main` with the data of the four arms. It downloads the artifacts of that run and writes the snapshot. When GitHub gives no newer run, the command prints a warning and keeps the committed file.

The build adds the file `data-stamps.json` to the site. It holds the run, its time, its commit and the version of the package. The section "CI platforms" shows the same stamp. The check of the site config fails when the run is older than 14 days.

To make the committed file new, start `pnpm --filter @typeset/site snapshot`. The command uses the GitHub command-line tool `gh`.

## The check in a browser

The site check opens the built site in a browser, at phone widths and at a desktop width. It fails on an error of the page. A job of `ci.yml` starts it on each pull request. The file `src/check-probe.ts` drives the sections of the home page.

The fonts of the lab come from another host. When that host has a fault, the lab shows a message and the check passes.

## The record of the breakers

The file `data/breakers-response.json` is a record of the format `response-records/1`. It holds the results of each line breaker on seeded corpus texts, and a fit of each measure. To make it again, start `pnpm --filter @typeset/site breakers`. A test fails when the file is not current. `docs/BREAKING.md` in the repository tells the study.

## The measures of the project

The build writes `kpi.json` into `dist`, in the format `kpi/1` of `@mark1russell7/site-pages`. A reader outside the site takes the measures of the project from this file.

- `unicode-files-at-100` counts the official test files of Unicode at 100 % in `data/conformance.json`.
- `arms-within-bound` counts the arms of `data/ci-snapshot.json` where each cell of the engine summary is at most 1.28 in 1/64 px.
- The time of `arms-within-bound` is the time of its fonts run. The time of `unicode-files-at-100` is the time of the commit of its record.
- The time of the file is the newest of these times, not the time of the build. In a shallow clone, git gives a wrong time for the Unicode record, so that measure then has no time.
- The build stops when the file is missing or has no measure with a time. Do not commit `kpi.json`.

## Commands

- `pnpm --filter @typeset/site dev` starts the site on a local server.
- `pnpm --filter @typeset/site build` writes the site to `dist`.
- `pnpm --filter @typeset/site test` examines the data functions.
