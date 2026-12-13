/** The commit of the repository `hyphenation/tex-hyphen` that holds the pattern files. */
export const texHyphenCommit = "5684c0f51c0b81133db2efbe60a408b4155a3ff5";

/** The folder of the pattern files in that repository. */
const patternFolder = "hyph-utf8/tex/generic/hyph-utf8/patterns/tex";

/** The source of a word list. */
export interface WordList {
  /** The name of the list, with its version. */
  readonly name: string;
  /** The place of the list. */
  readonly url: string;
  /** The SHA-256 of the file that gave the sample in `data/hyphen`. */
  readonly sha256: string;
  /**
   * These URLs give the same bytes as `url`. A download tries them first: Project Gutenberg asks each automated download to use a
   * mirror. The SHA-256 of each read decides, so a mirror cannot change a result.
   */
  readonly mirrors?: readonly string[];
  /** The terms of the list. */
  readonly license: string;
  /** This value is `true` when the list does not come from the project of the patterns. */
  readonly independent: boolean;
}

/**
 * The least rates of a language set on its word list: a ratchet. A new set must hold or raise both rates. So a gain in `found` does not
 * hide a loss in `confirmed`, the share of correct hyphens.
 */
export interface RateFloor {
  /** The least share of the places of the list that the set gives. */
  readonly found: number;
  /** The least share of the places of the set that the list holds. */
  readonly confirmed: number;
}

/**
 * The part of a word list that an editor changed with a hint. A module of rules makes the other entries of the list. A pages dump of
 * the same wiki tells which entries have a hint.
 */
export interface HintedPart {
  /** The pages dump, with its place and its SHA-256. */
  readonly dump: WordList;
  /** The least rates of the set on the sample of the part. */
  readonly floor: RateFloor;
}

/** A language set: a pattern file, the name of its license, a word list and the floors of its rates. */
export interface HyphenFile {
  readonly language: string;
  /** The file name in the folder of the pattern files. */
  readonly name: string;
  readonly sha256: string;
  readonly license: string;
  readonly list: WordList;
  readonly floor: RateFloor;
  /** The part of the list with a hint, when a module of rules makes most of the list. */
  readonly hinted?: HintedPart;
}

/** This function gives a fault for each rate of a language that is below its floor. */
export function floorFaults(language: string, rates: RateFloor, floor: RateFloor): string[] {
  return (["found", "confirmed"] as const).filter((name) => rates[name] < floor[name]).map((name) => `${language}: ${name} ${rates[name]} is below the floor ${floor[name]}`);
}

/** The language sets. */
export const hyphenFiles: readonly HyphenFile[] = [
  {
    language: "en-us",
    name: "hyph-en-us.tex",
    sha256: "f4ffcd96c5cbc886bdad23f95dcae8edc3cd3620eae62f7946eceda97c4e68f8",
    license: "the all-permissive notice of Gerard D.C. Kuiken",
    list: {
      name: "Moby Hyphenator II",
      url: "https://www.gutenberg.org/files/3204/files/mhyph.txt",
      mirrors: ["https://mirrors.xmission.com/gutenberg/3/2/0/3204/files/mhyph.txt", "https://gutenberg.pglaf.org/3/2/0/3204/files/mhyph.txt"],
      sha256: "eeb30474c86b8af3469035ec1a0913e35905325ca885290db9dfed9881e230ac",
      license: "public domain",
      independent: true,
    },
    floor: { found: 0.7575, confirmed: 0.9537 },
  },
  {
    language: "de",
    name: "hyph-de-1996.tex",
    sha256: "374ad1ce3263f8a2791ec070ef9b516c532dae64456f3fb656e617e8ae53a9d3",
    license: "MIT",
    list: {
      name: "German Wiktionary, kaikki.org extract of 2026-10-30",
      url: "https://kaikki.org/dictionary/downloads/de/de-extract.jsonl.gz",
      sha256: "39ea559834e4cbcd2f1cc686037fc6ddc4590f29af94fd143292146ad9bf24c5",
      license: "CC BY-SA 4.0",
      independent: true,
    },
    floor: { found: 0.9607, confirmed: 0.9904 },
  },
  {
    language: "fr",
    name: "hyph-fr.tex",
    sha256: "526cad6fe8f52fcd3caa3fcaf667cb1740cfc14bca198680e00dc343a84594de",
    license: "MIT",
    list: {
      name: "Lexique 3.83, column orthosyll",
      url: "http://www.lexique.org/databases/Lexique383/Lexique383.zip",
      sha256: "e181d132b3b0d3d87efc98d376968441b517353933011cebea5366321a6024e6",
      license: "CC BY-SA 4.0",
      independent: true,
    },
    floor: { found: 0.8278, confirmed: 0.9993 },
  },
  {
    language: "es",
    name: "hyph-es.tex",
    sha256: "6a2e5f39a991a23d1cd8a23dbd0f6fe96a9f07561a6695f4f3320f47030e236c",
    license: "MIT",
    list: {
      name: "Spanish Wiktionary, kaikki.org extract of 2026-10-30",
      url: "https://kaikki.org/dictionary/downloads/es/es-extract.jsonl.gz",
      sha256: "0a7a02456ecf34dd3419e0d5adf4f18da5531487dde31829d126afe86eade861",
      license: "CC BY-SA 4.0",
      independent: true,
    },
    floor: { found: 0.9483, confirmed: 0.9984 },
    hinted: {
      dump: {
        name: "Spanish Wiktionary, pages dump of 2026-10-01",
        url: "https://dumps.wikimedia.org/eswiktionary/20261001/eswiktionary-20261001-pages-articles.xml.bz2",
        sha256: "b10214827500ab323e06e59ceeb783e04c8be051f184b4ffe9b59efcb5f54f20",
        license: "CC BY-SA 4.0",
        independent: true,
      },
      floor: { found: 0.8593, confirmed: 0.9802 },
    },
  },
];

/**
 * The TUGboat list of hyphen exceptions for US English. It is a second list that does not come from Moby. The training of `en-us`
 * scores each set on it, so a gain does not come only from the rules of one dictionary.
 */
export const tugboatExceptions: WordList = {
  name: "TUGboat hyphenation exceptions for US English (ushyphex.tex, 2021)",
  url: "https://mirrors.ctan.org/info/digests/tugboat/hyphenex/ushyphex.tex",
  mirrors: [
    "https://mirrors.mit.edu/CTAN/info/digests/tugboat/hyphenex/ushyphex.tex",
    "https://ctan.math.utah.edu/ctan/tex-archive/info/digests/tugboat/hyphenex/ushyphex.tex",
  ],
  sha256: "9392bd6e14b2f34ebc31d2ba4eddb7d1266bf563bfd89c6161f63cfd7f00ef5c",
  license: "free use, change and distribution, by the notice of the TeX Users Group",
  independent: true,
};

/**
 * Webster's Unabridged Dictionary of 1913, from Project Gutenberg. It marks the syllables of each headword. It does not come from Moby,
 * from `ushyphmax.tex` or from the TUGboat list. The patterns of Liang come from another dictionary of Merriam-Webster, so the
 * convention is related. Its syllables are not exactly hyphens, and its spellings are of 1913.
 */
export const webster1913: WordList = {
  name: "Webster's Unabridged Dictionary of 1913 (Project Gutenberg 29765)",
  url: "https://www.gutenberg.org/files/29765/29765-0.txt",
  mirrors: ["https://mirrors.xmission.com/gutenberg/2/9/7/6/29765/29765-0.txt", "https://gutenberg.pglaf.org/2/9/7/6/29765/29765-0.txt"],
  sha256: "4d9c7a6f3b27add378aea8db3afc4d9190c2f4a6bd4341755b514155ab91873a",
  license: "public domain",
  independent: true,
};

/** A file that the jobs Train en-us and Cause en-us download: its name in the folder of the run, and its word list. */
export interface TrainDownload {
  readonly file: string;
  readonly list: WordList;
}

/**
 * The files that the jobs Train en-us and Cause en-us download. The workflow Pinned files keeps them in the cache of the Actions, so
 * a run of a pull request reads them from the cache. Each read checks the SHA-256 of the file, so a file from the cache cannot change a
 * result.
 */
export const trainDownloads: Readonly<Record<"moby" | "tugboat" | "webster", TrainDownload>> = {
  moby: { file: "mhyph.txt", list: hyphenFiles.find((file) => file.language === "en-us")!.list },
  tugboat: { file: "ushyphex.tex", list: tugboatExceptions },
  webster: { file: "webster-1913.txt", list: webster1913 },
};

/** This function gives the URL of a pattern file at the pinned commit. */
export function hyphenUrl(file: HyphenFile): string {
  return `https://raw.githubusercontent.com/hyphenation/tex-hyphen/${texHyphenCommit}/${patternFolder}/${file.name}`;
}
