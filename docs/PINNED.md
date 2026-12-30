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

## The license of each file

Each license lets this repository publish its file with no change. So no gate needs a mirror. A test holds each row equal to the license in the sources of the gates. It also fails when a file of `pinned.json` has no row.

| File | Source | License | Notice |
|---|---|---|---|
| `LineBreak.txt` | Unicode Character Database 17.0.0 | Unicode License v3 | In this document |
| `EastAsianWidth.txt` | Unicode Character Database 17.0.0 | Unicode License v3 | In this document |
| `DerivedBidiClass.txt` | Unicode Character Database 17.0.0 | Unicode License v3 | In this document |
| `BidiBrackets.txt` | Unicode Character Database 17.0.0 | Unicode License v3 | In this document |
| `GraphemeBreakTest.txt` | Unicode Character Database 17.0.0 | Unicode License v3 | In this document |
| `WordBreakTest.txt` | Unicode Character Database 17.0.0 | Unicode License v3 | In this document |
| `LineBreakTest.txt` | Unicode Character Database 17.0.0 | Unicode License v3 | In this document |
| `BidiTest.txt` | Unicode Character Database 17.0.0 | Unicode License v3 | In this document |
| `BidiCharacterTest.txt` | Unicode Character Database 17.0.0 | Unicode License v3 | In this document |
| `hyph-en-us.tex` | `hyphenation/tex-hyphen` | the all-permissive notice of Gerard D.C. Kuiken | In the file |
| `hyph-de-1996.tex` | `hyphenation/tex-hyphen` | MIT | In the file |
| `hyph-fr.tex` | `hyphenation/tex-hyphen` | MIT | In the file |
| `hyph-es.tex` | `hyphenation/tex-hyphen` | MIT | In the file |
| `Lexique383.tsv` | Lexique 3.83 | CC BY-SA 4.0 | In this document |
| `mhyph.txt` | Moby Hyphenator II, Project Gutenberg 3204 | public domain | Not necessary |
| `ushyphex.tex` | TUGboat, from CTAN | free use, change and distribution, by the notice of the TeX Users Group | In the file |
| `webster-1913.txt` | Project Gutenberg 29765 | public domain | In this document |
| `noto-sans.ttf` | `google/fonts` | SIL Open Font License 1.1 | In the file |
| `noto-serif.ttf` | `google/fonts` | SIL Open Font License 1.1 | In the file |
| `noto-sans-mono.ttf` | `google/fonts` | SIL Open Font License 1.1 | In the file |
| `noto-sans-arabic.ttf` | `google/fonts` | SIL Open Font License 1.1 | In the file |
| `noto-sans-hebrew.ttf` | `google/fonts` | SIL Open Font License 1.1 | In the file |
| `noto-sans-devanagari.ttf` | `google/fonts` | SIL Open Font License 1.1 | In the file |
| `noto-sans-thai.ttf` | `google/fonts` | SIL Open Font License 1.1 | In the file |
| `noto-sans-sc.ttf` | `google/fonts` | SIL Open Font License 1.1 | In the file |
| `noto-sans-jp.ttf` | `google/fonts` | SIL Open Font License 1.1 | In the file |
| `noto-sans-kr.ttf` | `google/fonts` | SIL Open Font License 1.1 | In the file |
| `noto-emoji.ttf` | `google/fonts` | SIL Open Font License 1.1 | In the file |
| `source-sans-3.ttf` | `google/fonts` | SIL Open Font License 1.1 | In the file |
| `noto-sans-bengali.ttf` | `google/fonts` | SIL Open Font License 1.1 | In the file |
| `noto-sans-khmer.ttf` | `google/fonts` | SIL Open Font License 1.1 | In the file |
| `noto-sans-mongolian.ttf` | `google/fonts` | SIL Open Font License 1.1 | In the file |

The column "Notice" tells where the copy has its notice. These notices are for the files that do not hold their full terms:

- **Unicode files:** The Unicode License v3 asks for its notice with the copies. The last section of this document has it.
- **`Lexique383.tsv`:** Lexique 3.83, by Boris New and Christophe Pallier, <http://www.lexique.org>. The license is CC BY-SA 4.0, <https://creativecommons.org/licenses/by-sa/4.0/>. The file has no change.
- **`webster-1913.txt`:** The text is in the public domain in the United States. Its first and last lines hold the name Project Gutenberg, a trademark. The terms are at <https://www.gutenberg.org/policy/license.html>.

## Add or change a file

1. Make sure that the license lets this repository publish the file. Add its row to the table of the licenses.
2. Change the source of the file in its package, and its entry in `pinned.json`. A test keeps the two the same.
3. Start `pnpm --filter @typeset/corpus exec rigor-pinned refresh --manifest ../../pinned.json --folder <folder>`.
4. Push the change.

The command of step 3 gets each file that the store does not have from its URL. It checks the size and the SHA-256, and then it uploads the file. It needs `gh` and a login that can write releases. With `--all`, it also checks that each URL gives the same bytes as before. No workflow starts this command, so a person starts it before a merge.

## The notice of the Unicode files

```text
UNICODE LICENSE V3

COPYRIGHT AND PERMISSION NOTICE

Copyright © 2025 Unicode, Inc.

NOTICE TO USER: Carefully read the following legal agreement. BY
DOWNLOADING, INSTALLING, COPYING OR OTHERWISE USING DATA FILES, AND/OR
SOFTWARE, YOU UNEQUIVOCALLY ACCEPT, AND AGREE TO BE BOUND BY, ALL OF THE
TERMS AND CONDITIONS OF THIS AGREEMENT. IF YOU DO NOT AGREE, DO NOT
DOWNLOAD, INSTALL, COPY, DISTRIBUTE OR USE THE DATA FILES OR SOFTWARE.

Permission is hereby granted, free of charge, to any person obtaining a
copy of data files and any associated documentation (the "Data Files") or
software and any associated documentation (the "Software") to deal in the
Data Files or Software without restriction, including without limitation
the rights to use, copy, modify, merge, publish, distribute, and/or sell
copies of the Data Files or Software, and to permit persons to whom the
Data Files or Software are furnished to do so, provided that either (a)
this copyright and permission notice appear with all copies of the Data
Files or Software, or (b) this copyright and permission notice appear in
associated Documentation.

THE DATA FILES AND SOFTWARE ARE PROVIDED "AS IS", WITHOUT WARRANTY OF ANY
KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF
MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT OF
THIRD PARTY RIGHTS.

IN NO EVENT SHALL THE COPYRIGHT HOLDER OR HOLDERS INCLUDED IN THIS NOTICE
BE LIABLE FOR ANY CLAIM, OR ANY SPECIAL INDIRECT OR CONSEQUENTIAL DAMAGES,
OR ANY DAMAGES WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS,
WHETHER IN AN ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION,
ARISING OUT OF OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THE DATA
FILES OR SOFTWARE.

Except as contained in this notice, the name of a copyright holder shall
not be used in advertising or otherwise to promote the sale, use or other
dealings in these Data Files or Software without prior written
authorization of the copyright holder.

SPDX-License-Identifier: Unicode-3.0
```
