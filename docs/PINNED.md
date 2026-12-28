# Pinned files

The gates of this repository read files that other projects publish: the Unicode files, the hyphen patterns, the word lists and the fonts. No gate gets these files from the servers of those projects. Thus a server that is slow or down cannot change the result of a gate.

## The rule

- The manifest `pinned.json` lists each file with its URL, its SHA-256, its size and its group.
- The URL is the origin of the file. For the three lists of `en-us`, it is a mirror, because the hosts of the origins often refuse a program. Only the refresh reads the URL.
- The store is the release `pinned-files` of this repository, with one asset for each file. The name of an asset starts with the first 16 digits of the SHA-256.
- One reader gives the files to each gate: `openPinned` of `@typeset/corpus/pinned`. A gate names itself, and it can read only the files of its groups.
- The reader keeps a file of the folder that has the correct SHA-256. It gets each other file from the store.
- The reader asks no origin and no mirror. The test `packages/conformance/src/no-mirror.test.ts` holds this rule for each command.
- The release is public, so a gate needs no token.

## A file that does not come

| The store | A gate of CI and Hyphen train | Fonts, Bench, and each command with `--write` |
|---|---|---|
| Gives no answer after 3 tries | The warning "no read" and the exit code 0 | The exit code 1 |
| Does not have the asset | The exit code 1 | The exit code 1 |
| Gives a different SHA-256 | The exit code 1 | The exit code 1 |

A "no read" is not a pass and not a failure of the change. The record of the job has the schema `typeset-no-read/1` and each try. Start the job again to get a score.

## The groups

| Group | Files | License | Gates |
|---|---|---|---|
| `unicode` | 9 files of the Unicode Character Database | Unicode License | CI, `conformance` |
| `patterns` | 4 TeX pattern files | `packages/conformance/src/hyphen/sources.ts` has the license of each file | CI, `conformance` |
| `lexique` | `Lexique383.tsv` | CC BY-SA 4.0 | CI, `conformance` |
| `en-us-lists` | `mhyph.txt` and `ushyphex.tex` | Public domain, and the notice of the TeX Users Group | Hyphen train, `train` and `cause` |
| `webster` | `webster-1913.txt` | Public domain | Hyphen train, `cause` |
| `fonts` | 15 font files | SIL Open Font License | Fonts, `widths`, and Bench, `bench` |

The command `pnpm pinned` lists each file with its asset, its SHA-256 and its jobs.

To compare the store with the manifest, do these steps:

1. Start `gh release view pinned-files --json assets > assets.json`.
2. Start `pnpm pinned --assets assets.json`. It ends with 1 when an asset is absent or different.

## Add or change a file

1. Make sure that the license lets this repository publish the file.
2. Change the source of the file in its package, and its entry in `pinned.json`. A test keeps the two the same.
3. Start `pnpm --filter @typeset/corpus exec rigor-pinned refresh --manifest ../../pinned.json --folder <folder>`.
4. Push the change.

The command of step 3 gets each file that the store does not have from its URL. It checks the size and the SHA-256, and then it uploads the file. It needs `gh` and a login that can write releases. With `--all`, it also checks that each URL gives the same bytes as before. No workflow starts this command, so a person starts it before a merge.
