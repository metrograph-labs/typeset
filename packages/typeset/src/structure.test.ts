import { random, seedOf } from "@mark1russell7/rigor-generators";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import * as entry from "./structure.ts";
import { COUNT_ADD, SHAPED_WIDTH, TEXT_JOIN, TEXT_JSON, TEXT_LENGTH, TEXT_ORDER, TEXT_WIDTH, TEXTS, textStructures, TYPES } from "./structure.ts";
import { Text } from "./text.ts";

/** A structure of the entry as the tests read it: the fields of each level, with no type of their values. */
type Structure = Readonly<Record<string, any>>;

/** One law: the count of its arguments, and the test of one tuple of values. */
interface Law {
  readonly arity: number;
  readonly holds: (s: Structure, ...values: any[]) => boolean;
}

const same = (s: Structure, a: unknown, b: unknown): boolean => s["carrier"].equals(a, b);
const inTarget = (s: Structure, a: unknown, b: unknown): boolean => s["target"].carrier.equals(a, b);

/** The laws that the entry claims, by the name of the claim. A claim with no line here fails a test. */
const LAWS: Readonly<Record<string, Law>> = {
  closed: { arity: 2, holds: (s, a, b) => s["carrier"].contains(s["op"].apply(a, b)) },
  associative: { arity: 3, holds: (s, a, b, c) => same(s, s["op"].apply(s["op"].apply(a, b), c), s["op"].apply(a, s["op"].apply(b, c))) },
  commutative: { arity: 2, holds: (s, a, b) => same(s, s["op"].apply(a, b), s["op"].apply(b, a)) },
  leftIdentity: { arity: 1, holds: (s, a) => same(s, s["op"].apply(s["identity"].value, a), a) },
  rightIdentity: { arity: 1, holds: (s, a) => same(s, s["op"].apply(a, s["identity"].value), a) },
  reflexive: { arity: 1, holds: (s, a) => s["leq"].apply(a, a) },
  antisymmetric: { arity: 2, holds: (s, a, b) => !(s["leq"].apply(a, b) && s["leq"].apply(b, a)) || same(s, a, b) },
  transitive: { arity: 3, holds: (s, a, b, c) => !(s["leq"].apply(a, b) && s["leq"].apply(b, c)) || s["leq"].apply(a, c) },
  total: { arity: 2, holds: (s, a, b) => s["leq"].apply(a, b) || s["leq"].apply(b, a) },
  encodesToJson: { arity: 1, holds: (s, a) => JSON.parse(JSON.stringify(s["encode"].apply(a))) === s["encode"].apply(a) },
  decodesBack: {
    arity: 1,
    holds: (s, a) => {
      const back = s["decode"].apply(JSON.parse(JSON.stringify(s["encode"].apply(a))));
      return back.tag === "ok" && same(s, back.value, a);
    },
  },
  refusesForeign: { arity: 0, holds: (s) => s["foreign"].length > 0 && s["foreign"].every((value: unknown) => s["decode"].apply(value).tag === "err") },
  mapClosed: { arity: 1, holds: (s, a) => s["target"].carrier.contains(s["map"].apply(a)) },
  keepsOperations: { arity: 2, holds: (s, a, b) => inTarget(s, s["map"].apply(s["source"].op.apply(a, b)), s["target"].op.apply(s["map"].apply(a), s["map"].apply(b))) },
  keepsIdentities: { arity: 0, holds: (s) => inTarget(s, s["map"].apply(s["source"].identity.value), s["target"].identity.value) },
};

const lawOf = (name: string): Law => {
  const law = LAWS[name];
  if (law === undefined) throw new Error(`the claim ${name} has no law in this test`);
  return law;
};

/** This function gives the claimed laws of a structure that fail on random values. The seed comes from the names. */
async function failuresOf(structure: Structure): Promise<string[]> {
  // The domain draws each value, so the values are the same values that a check of the entry reads
  const value = fc.integer({ min: 0, max: 2 ** 31 - 1 }).map((seed) => structure["carrier"].sample(random(seed)));
  const failed: string[] = [];
  for (const name of Object.keys(structure["claims"])) {
    const { arity, holds } = lawOf(name);
    const property = fc.property(fc.array(value, { minLength: arity, maxLength: arity }), (values) => holds(structure, ...values));
    try {
      await fc.assert(property, { seed: seedOf(`structure/${structure["name"]}/${name}`), numRuns: 400 });
    } catch {
      failed.push(name);
    }
  }
  return failed;
}

const structures: readonly Structure[] = [...TYPES.flatMap((type) => [...type.codecs, ...type.structures, ...type.maps]), COUNT_ADD];

const text = (value: string): Text => {
  const read = TEXT_JSON.decode.apply(value);
  if (read.tag === "err") throw new Error(read.error);
  return read.value;
};

describe("the entry /structure", () => {
  it("gives each part of its list with a name too", () => {
    const named = new Set<unknown>(Object.values(entry));
    const listed = TYPES.flatMap((type) => [type.domain, ...type.codecs, ...type.structures, ...type.maps]);
    expect(listed.filter((part) => !named.has(part))).toEqual([]);
    expect(TYPES.map(({ name }) => name)).toEqual(["Text"]);
  });

  it.each(structures.map((structure) => ({ name: structure["name"] as string, structure })))("each claim of $name holds on random values", async ({ structure }) => {
    expect(Object.keys(structure["claims"]).length).toBeGreaterThan(0);
    expect(await failuresOf(structure)).toEqual([]);
  });

  it("each sample is a member of the domain, and two samples have the same text only when they are equal", async () => {
    const value = fc.integer({ min: 0, max: 2 ** 31 - 1 }).map((seed) => TEXTS.sample(random(seed)));
    let equal = 0;
    let trees = 0;
    await fc.assert(
      fc.property(value, value, (a, b) => {
        if (TEXTS.equals(a, b)) equal++;
        if (a.height > 0) trees++;
        return TEXTS.contains(a) && TEXTS.equals(a, a) && TEXTS.equals(a, b) === (TEXTS.show(a) === TEXTS.show(b));
      }),
      { seed: seedOf("structure/domain"), numRuns: 2000 },
    );
    // The samples reach the two sides of each test: equal texts, and texts of more than one leaf
    expect(equal).toBeGreaterThan(10);
    expect(trees).toBeGreaterThan(200);
  });

  it("each refutation breaks its law", () => {
    const refuted = structures.flatMap((structure) => ((structure["refuted"] ?? []) as readonly { law: string; arguments: readonly unknown[] }[]).map((line) => ({ structure, ...line })));
    expect(refuted.map(({ law }) => law)).toEqual(["commutative", "keepsOperations"]);
    for (const { structure, law, arguments: values } of refuted) {
      expect(values).toHaveLength(lawOf(law).arity);
      expect(lawOf(law).holds(structure, ...values), law).toBe(false);
    }
  });

  it("a text of a different width function or different options is not in the domain", () => {
    const width = (value: string): number => value.length;
    expect(TEXTS.contains(Text.from("a", width))).toBe(false);
    const { domain } = textStructures("texts of one font", width);
    expect([domain.contains(Text.from("a", width)), domain.contains(Text.from("a", width, { chunk: 4 }))]).toEqual([true, false]);
    expect(domain.contains("a" as unknown as Text)).toBe(false);
  });
});

describe("a wrong operation fails a law", () => {
  /** Each wrong operation with the laws that it must fail. */
  const wrongs: readonly { readonly name: string; readonly structure: Structure; readonly field: string; readonly apply: unknown; readonly laws: readonly string[] }[] = [
    { name: "a join that drops the second text", structure: TEXT_JOIN, field: "op", apply: (a: Text) => a, laws: ["leftIdentity"] },
    { name: "a join that puts a space between", structure: TEXT_JOIN, field: "op", apply: (a: Text, b: Text) => a.concat(text(" ")).concat(b), laws: ["leftIdentity", "rightIdentity"] },
    { name: "a join that gives a string", structure: TEXT_JOIN, field: "op", apply: (a: Text, b: Text) => `${a}${b}`, laws: ["closed"] },
    { name: "an identity that is a space", structure: { ...TEXT_JOIN, identity: { ...TEXT_JOIN.identity, value: text(" ") } }, field: "identity", apply: undefined, laws: ["leftIdentity", "rightIdentity"] },
    { name: "a join that depends on its order", structure: TEXT_JOIN, field: "op", apply: (a: Text, b: Text) => (a.length > b.length ? a.concat(b) : b.concat(a)), laws: ["associative"] },
    { name: "an order by the length", structure: TEXT_ORDER, field: "leq", apply: (a: Text, b: Text) => a.length <= b.length, laws: ["antisymmetric"] },
    { name: "an order with no equal values", structure: TEXT_ORDER, field: "leq", apply: (a: Text, b: Text) => `${a}` < `${b}`, laws: ["reflexive"] },
    { name: "an order by the start of a text", structure: TEXT_ORDER, field: "leq", apply: (a: Text, b: Text) => `${b}`.startsWith(`${a}`), laws: ["total"] },
    { name: "an order that is not transitive", structure: TEXT_ORDER, field: "leq", apply: (a: Text, b: Text) => b.length - a.length > -2, laws: ["transitive"] },
    { name: "a length by code points", structure: TEXT_LENGTH, field: "map", apply: (a: Text) => BigInt([...`${a}`].length), laws: ["keepsOperations"] },
    { name: "a length with one more", structure: TEXT_LENGTH, field: "map", apply: (a: Text) => BigInt(a.length + 1), laws: ["keepsOperations", "keepsIdentities"] },
    { name: "a length that is a number", structure: TEXT_LENGTH, field: "map", apply: (a: Text) => a.length, laws: ["mapClosed"] },
    { name: "a width with a border", structure: TEXT_WIDTH, field: "map", apply: (a: Text) => BigInt(a.width + 8), laws: ["keepsOperations", "keepsIdentities"] },
    { name: "a width of the longest line", structure: TEXT_WIDTH, field: "map", apply: (a: Text) => BigInt(Math.max(...`${a}`.split("\n").map((line) => text(line).width))), laws: ["keepsOperations"] },
    { name: "a decoder that trims", structure: TEXT_JSON, field: "decode", apply: (json: unknown) => (typeof json === "string" ? { tag: "ok", value: text(json.trim()) } : { tag: "err", error: "" }), laws: ["decodesBack"] },
    { name: "a decoder that takes each value", structure: TEXT_JSON, field: "decode", apply: (json: unknown) => ({ tag: "ok", value: text(String(json)) }), laws: ["refusesForeign"] },
    { name: "an encoder that gives the text object", structure: TEXT_JSON, field: "encode", apply: (a: Text) => a, laws: ["encodesToJson", "decodesBack"] },
  ];

  it.each(wrongs)("$name fails $laws", async ({ structure, field, apply, laws }) => {
    const wrong = apply === undefined ? structure : { ...structure, [field]: { ...structure[field], apply } };
    expect(await failuresOf(wrong)).toEqual(expect.arrayContaining([...laws]));
  });

  it("each claimed law of the texts fails for one of them", () => {
    const claimed = new Set([TEXT_JOIN, TEXT_ORDER, TEXT_LENGTH, TEXT_WIDTH, TEXT_JSON].flatMap(({ claims }) => Object.keys(claims)));
    expect([...claimed].filter((law) => !wrongs.some(({ laws }) => laws.includes(law)))).toEqual([]);
  });
});

describe("the width of a join", () => {
  /** A font with a ligature in a word, and a kerning between two adjacent characters, also at a space. It obeys the separator law. */
  const shaped = (value: string): number => {
    let width = 0;
    for (let i = 0; i < value.length; i++) width += 40 + (value.charCodeAt(i) % 7) + (i === 0 ? 0 : ((value.charCodeAt(i - 1) * 31 + value.charCodeAt(i)) % 5) - 2);
    return width - 6 * (value.split("fi").length - 1);
  };
  const { join, domain } = textStructures("texts of a shaped font", shaped, { chunk: 4 });
  const tailOf = (value: string): string => value.slice(Math.max(0, value.lastIndexOf(" "), value.lastIndexOf("\t")));
  const headOf = (value: string): string => /^[^ \t]*[ \t]?/u.exec(value)![0];
  const seamOf = (a: string, b: string): number => shaped(tailOf(a) + headOf(b)) - shaped(tailOf(a)) - shaped(headOf(b));

  it("is the sum of the two widths and the seam, so it is the sum only when the seam is 0", async () => {
    const value = fc.integer({ min: 0, max: 2 ** 31 - 1 }).map((seed) => domain.sample(random(seed)));
    const seams = { zero: 0, other: 0 };
    await fc.assert(
      fc.property(value, value, (a, b) => {
        const seam = seamOf(`${a}`, `${b}`);
        seams[seam === 0 ? "zero" : "other"]++;
        const joined = join.op.apply(a, b).width;
        expect(joined).toBe(a.width + b.width + seam);
        expect(joined === a.width + b.width).toBe(seam === 0);
      }),
      { seed: seedOf("structure/seam"), numRuns: 1000 },
    );
    expect(Math.min(seams.zero, seams.other)).toBeGreaterThan(100);
  });

  it("is not the sum for a ligature across the join", () => {
    const [f, i] = SHAPED_WIDTH.refuted[0].arguments;
    expect([`${f}`, `${i}`]).toEqual(["f", "i"]);
    expect(f.concat(i).width).toBe(f.width + i.width - 60);
  });

  it("is not the sum for a kerning across the join, also when the join is at a space", () => {
    const kerned = (value: string): number => 10 * value.length - (value.split("AV").length - 1) - 2 * (value.split("T ").length - 1);
    const make = (value: string): Text => Text.from(value, kerned);
    expect([make("A").concat(make("V")).width, make("A").width + make("V").width]).toEqual([19, 20]);
    expect([make("T").concat(make(" a")).width, make("T").width + make(" a").width]).toEqual([28, 30]);
    // The same two letters with a join at a different place have no seam
    expect(make("AV").concat(make(" T")).width).toBe(make("AV").width + make(" T").width);
  });

  it("is not always the sum of numbers that round", () => {
    const tenth = (value: string): number => value.length * 0.1;
    const [a, b] = [Text.from("a", tenth), Text.from("bbbbb", tenth)];
    expect(a.concat(b).width).not.toBe(a.width + b.width);
    expect(a.concat(b).width).toBeCloseTo(a.width + b.width, 12);
  });
});
