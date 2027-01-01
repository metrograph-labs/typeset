/**
 * The entry `/structure` of the package: the type `Text` in the form of a type library. It has the domain, the way to
 * JSON and the join with the empty text. It also has the order, the length and the width. The objects are plain
 * data. They have the types of `@mark1russell7/structures/catalog`, which reads them. This file does not import it.
 *
 * Two texts join only when they have the same width function and options. Thus `textStructures` gives the structures of
 * one width function. The constants of this entry have a model font, because a check needs known widths.
 *
 * The length of a join is always the sum of the lengths. The width is not. A width function that obeys the separator law
 * gives `width(a + b) = width(a) + width(b) + seam`, with `seam = width(t + h) - width(t) - width(h)`. Here `t` is the
 * text of `a` from its last separator, and `h` is the text of `b` through its first separator.
 *
 * - The width is a sum at a join only when the seam of that join is 0.
 * - Kerning, a ligature or a contextual form across the join gives a seam that is not 0.
 * - The width is a sum at each join only when each code unit has one advance. `TEXT_WIDTH` is that map.
 * - `SHAPED_WIDTH` has a ligature, and it refutes the law.
 *
 * The sum of two numbers can also round. The two model fonts have whole advances, so their sums have no rounding.
 *
 * @packageDocumentation
 */
import type { WidthOf } from "./breaking/paragraph.ts";
import { Text, type TextOptions } from "./text/rope.ts";

/** The seeded draws that a sampler reads. A `Random` of `@mark1russell7/rigor-generators` has these methods. */
export interface Draw {
  /** This function gives `true` with the probability `p`. */
  chance(p: number): boolean;
  /** This function gives one value of a list. */
  pick<T>(values: readonly T[]): T;
  /** This function gives an integer from `min` to `max`. */
  int(min: number, max: number): number;
}

/** The result of a decoder: a value, or the reason of a refusal. */
export type Decoded<T> = { readonly tag: "ok"; readonly value: T } | { readonly tag: "err"; readonly error: string };

/** An operation with its name and its count of arguments. */
export interface Operation<Arity extends number, Apply> {
  readonly name: string;
  readonly symbol: string;
  readonly arity: Arity;
  readonly apply: Apply;
}

/** A set of values: their equality, their text and a sampler with a seed. */
export interface Domain<T> {
  readonly name: string;
  readonly description: string;
  readonly exact: true;
  readonly equals: (a: T, b: T) => boolean;
  readonly contains: (a: T) => boolean;
  readonly sample: (random: Draw) => T;
  readonly show: (a: T) => string;
}

/** The texts as JSON strings. */
export interface TextCodec {
  readonly level: "codec";
  readonly name: string;
  readonly carrier: Domain<Text>;
  readonly encode: Operation<1, (a: Text) => string>;
  readonly decode: Operation<1, (json: unknown) => Decoded<Text>>;
  /** The values that the decoder refuses. */
  readonly foreign: readonly unknown[];
  readonly claims: { readonly encodesToJson: true; readonly decodesBack: true; readonly refusesForeign: true };
}

/** The monoid of the texts: the join and the empty text. */
export interface TextJoin {
  readonly level: "monoid";
  readonly name: string;
  readonly carrier: Domain<Text>;
  readonly op: Operation<2, (a: Text, b: Text) => Text>;
  readonly identity: { readonly name: string; readonly symbol: string; readonly arity: 0; readonly value: Text };
  readonly claims: { readonly closed: true; readonly associative: true; readonly leftIdentity: true; readonly rightIdentity: true };
  readonly refuted: readonly [{ readonly law: "commutative"; readonly arguments: readonly [Text, Text]; readonly note: string }];
}

/** The total order of the texts. */
export interface TextOrder {
  readonly level: "order";
  readonly name: string;
  readonly carrier: Domain<Text>;
  readonly leq: Operation<2, (a: Text, b: Text) => boolean>;
  readonly claims: { readonly reflexive: true; readonly antisymmetric: true; readonly transitive: true; readonly total: true };
}

/** The non-negative integers. A sum has no limit and no rounding, because the values are `bigint`. */
export const COUNTS = {
  name: "N",
  description: "the non-negative integers over bigint",
  exact: true,
  equals: (a: bigint, b: bigint): boolean => a === b,
  contains: (a: bigint): boolean => typeof a === "bigint" && a >= 0n,
  sample: (random: Draw): bigint => (random.chance(0.15) ? random.pick([0n, 1n, 2n]) : BigInt(random.int(0, 2 ** 31)) * BigInt(random.int(1, 2 ** 31))),
  show: (a: bigint): string => `${a}`,
} as const;

/** The commutative monoid of the non-negative integers under add. It is the target of the length and of the width. */
export const COUNT_ADD = {
  level: "monoid",
  name: "N (+)",
  carrier: COUNTS as typeof COUNTS,
  op: { name: "add", symbol: "+", arity: 2, apply: (a: bigint, b: bigint): bigint => a + b },
  identity: { name: "zero", symbol: "0", arity: 0, value: 0n },
  claims: { closed: true, associative: true, commutative: true, leftIdentity: true, rightIdentity: true },
} as const;

/** The map that gives the count of UTF-16 code units of a text. The length of a join is the sum of the lengths. */
export interface TextLength {
  readonly level: "homomorphism";
  readonly name: string;
  readonly carrier: Domain<Text>;
  readonly source: TextJoin;
  readonly target: typeof COUNT_ADD;
  readonly map: Operation<1, (a: Text) => bigint>;
  readonly claims: { readonly mapClosed: true; readonly keepsOperations: true; readonly keepsIdentities: true };
}

/** The structures of the texts of one width function. */
export interface TextStructures {
  readonly domain: Domain<Text>;
  readonly json: TextCodec;
  readonly join: TextJoin;
  readonly order: TextOrder;
  readonly length: TextLength;
}

/** The parts of a sample: ligatures, separators, a combining mark, an emoji, and each half of a surrogate pair alone. */
const PIECES: readonly string[] = ["a", "b", "f", "i", "fi", "V", " ", " ", "\t", "\n", '"', "é", "e\u0301", "ل", "😀", "\ud83d", "\ude00"];

const EDGES: readonly string[] = ["", " ", "f", "i", "fi", "\ud83d", "\ude00", "null"];

const drawn = (random: Draw): string => (random.chance(0.2) ? random.pick(EDGES) : Array.from({ length: random.int(0, 9) }, () => random.pick(PIECES)).join(""));

/**
 * This function gives the structures of the texts of one width function, for example the widths of a font. The laws of
 * these structures hold for each width function, because the equality and the order read only the strings.
 *
 * It gives no map to the width, because that map keeps the join only for a width function with no seam.
 *
 * @param name - The name of the texts in a report, for example `"texts of Inter 14px"`.
 * @param width - The width function of each text.
 * @param options - The options of each text.
 */
export function textStructures(name: string, width: WidthOf, options: TextOptions = {}): TextStructures {
  const ropeOf = (value: string): Text => Text.from(value, width, options);
  const empty = ropeOf("");
  const domain: Domain<Text> = {
    name,
    description: "the texts of one width function: each string of UTF-16 code units, also with one half of a surrogate pair",
    exact: true,
    equals: (a, b) => a.length === b.length && a.toString() === b.toString(),
    contains: (a) => a instanceof Text && empty.canConcat(a),
    // Half of the samples are the join of two texts, so that equal texts also have different trees
    sample: (random) => (random.chance(0.5) ? ropeOf(drawn(random)) : ropeOf(drawn(random)).concat(ropeOf(drawn(random)))),
    show: (a) => JSON.stringify(a.toString()),
  };
  const join: TextJoin = {
    level: "monoid",
    name: `${name} (join)`,
    carrier: domain,
    op: { name: "join", symbol: "·", arity: 2, apply: (a, b) => a.concat(b) },
    identity: { name: "empty", symbol: "ε", arity: 0, value: empty },
    claims: { closed: true, associative: true, leftIdentity: true, rightIdentity: true },
    refuted: [{ law: "commutative", arguments: [ropeOf("a"), ropeOf("b")], note: '"a" · "b" is "ab", and "b" · "a" is "ba"' }],
  };
  return {
    domain,
    json: {
      level: "codec",
      name: `${name} as strings`,
      carrier: domain,
      encode: { name: "encode", symbol: "encode", arity: 1, apply: (a) => a.toString() },
      decode: {
        name: "decode",
        symbol: "decode",
        arity: 1,
        apply: (json) => (typeof json === "string" ? { tag: "ok", value: ropeOf(json) } : { tag: "err", error: "a text is a string" }),
      },
      foreign: [null, 0, true, ["a"], { text: "a" }, { length: 0 }],
      claims: { encodesToJson: true, decodesBack: true, refusesForeign: true },
    },
    join,
    order: {
      level: "order",
      name: `${name} (≤)`,
      carrier: domain,
      leq: { name: "leq", symbol: "≤", arity: 2, apply: (a, b) => a.toString() <= b.toString() },
      claims: { reflexive: true, antisymmetric: true, transitive: true, total: true },
    },
    length: {
      level: "homomorphism",
      name: `${name} → length`,
      carrier: domain,
      source: join,
      target: COUNT_ADD,
      map: { name: "length", symbol: "|·|", arity: 1, apply: (a) => BigInt(a.length) },
      claims: { mapClosed: true, keepsOperations: true, keepsIdentities: true },
    },
  };
}

/**
 * The width function of the first model font. The font has one advance for each UTF-16 code unit, in font units. It
 * has no kerning, no ligature and no contextual form. Its advances are different, so a width is not a multiple of the length.
 */
function unitWidth(text: string): number {
  let width = 0;
  for (let i = 0; i < text.length; i++) width += 200 + ((text.charCodeAt(i) * 37) % 600);
  return width;
}

/** The width function of the second model font: the same advances, and a ligature `fi` that is 60 units narrower. */
function ligatureWidth(text: string): number {
  return unitWidth(text) - 60 * (text.split("fi").length - 1);
}

// A leaf of 4 code units: most joins of the samples then make a tree
const MODEL: TextStructures = textStructures("texts", unitWidth, { chunk: 4 });

const SHAPED: TextStructures = textStructures("texts with a ligature", ligatureWidth, { chunk: 4 });

/** The domain: the texts of a model font. Each UTF-16 code unit has one advance, and the font has no kerning and no ligature. */
export const TEXTS: Domain<Text> = MODEL.domain;

/** The texts as JSON strings. The decoder refuses each value that is not a string. */
export const TEXT_JSON: TextCodec = MODEL.json;

/** The join of two texts, with the empty text as its identity. */
export const TEXT_JOIN: TextJoin = MODEL.join;

/** The total order of the texts by their UTF-16 code units, as `<=` of two strings. The empty text is the least. */
export const TEXT_ORDER: TextOrder = MODEL.order;

/** The map to the length. */
export const TEXT_LENGTH: TextLength = MODEL.length;

const WIDTH = { name: "width", symbol: "w", arity: 1, apply: (a: Text): bigint => BigInt(a.width) } as const;

/** The map to the width in font units. It keeps the join, because the model font of `TEXTS` has no seam. */
export const TEXT_WIDTH = {
  level: "homomorphism",
  name: "texts → width",
  carrier: TEXTS as Domain<Text>,
  source: TEXT_JOIN as TextJoin,
  target: COUNT_ADD as typeof COUNT_ADD,
  map: WIDTH as typeof WIDTH,
  claims: { mapClosed: true, keepsOperations: true, keepsIdentities: true },
} as const;

/** The map to the width with a second model font, which has a ligature `fi`. It does not keep the join, because a join can be in the ligature. */
export const SHAPED_WIDTH = {
  level: "structure-map",
  name: "texts with a ligature → width",
  carrier: SHAPED.domain as Domain<Text>,
  source: SHAPED.join as TextJoin,
  target: COUNT_ADD as typeof COUNT_ADD,
  map: WIDTH as typeof WIDTH,
  claims: { mapClosed: true, keepsIdentities: true },
  refuted: [
    {
      law: "keepsOperations",
      arguments: [Text.from("f", ligatureWidth, { chunk: 4 }) as Text, Text.from("i", ligatureWidth, { chunk: 4 }) as Text],
      note: 'the ligature of "f" · "i" is 60 units narrower than the two letters',
    },
  ],
} as const;

/** The types of this library. The function `checkPackage` of `@mark1russell7/structures/catalog` reads this list. */
export const TYPES = [
  {
    name: "Text",
    domain: TEXTS as Domain<Text>,
    codecs: [TEXT_JSON as TextCodec],
    structures: [TEXT_JOIN as TextJoin, TEXT_ORDER as TextOrder],
    maps: [TEXT_LENGTH as TextLength, TEXT_WIDTH as typeof TEXT_WIDTH, SHAPED_WIDTH as typeof SHAPED_WIDTH],
  },
] as const;
