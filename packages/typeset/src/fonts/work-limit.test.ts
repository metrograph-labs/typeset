/** The limits of the work that a font file can ask for. Each font here is small, and without a limit its work does not end. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { Bytes, assembleTtf, coverage, fontOf, lookup, single, substitutionTable, tableSet } from "../../test/fonts.ts";
import { Reader } from "./binary.ts";
import { indicShaper, measureWidth, readFont, shapingBudget, shapingRisks, type Font, type MeasureOptions } from "./index.ts";

const latin: MeasureOptions = { script: "latn" };
const repeat = <T>(count: number, item: (index: number) => T): T[] => Array.from({ length: count }, (_, index) => item(index));

/** This function builds a context rule of format 3 for the glyph 1, with one record for each lookup of `nested`. */
const context = (nested: readonly number[]): Bytes => new Bytes().u16(3, 1, nested.length, 8 + nested.length * 4, ...nested.flatMap((index) => [0, index])).bytes(coverage(1));
/** This function builds a chained context rule of format 3 for the glyph 1, with no backtrack and no lookahead. */
const chained = (nested: readonly number[]): Bytes => new Bytes().u16(3, 0, 1, 12 + nested.length * 4, 0, nested.length, ...nested.flatMap((index) => [0, index])).bytes(coverage(1));
/** This function builds a multiple substitution of the glyph 1. */
const multiple = (...to: number[]): Bytes => new Bytes().u16(1, 8, 1, 14).bytes(coverage(1)).u16(to.length, ...to);
/** This function builds a font whose feature `calt` starts the first of the lookups. */
const calt = (...lookups: Bytes[]): Font => fontOf({ gsub: substitutionTable([["calt", 0]], lookups), gpos: null });

afterEach(() => {
  vi.restoreAllMocks();
});

describe("the budget of the substitutions", () => {
  it("grows with the length of the text, and has a minimum", () => {
    expect(shapingBudget(1)).toEqual({ operations: 16384, glyphs: 16384 });
    expect(shapingBudget(1000)).toEqual({ operations: 1024000, glyphs: 64000 });
  });

  it.each([
    ["a context", 5, context([0, 0])],
    ["a chained context", 6, chained([0, 0])],
  ])("stops %s that nests itself two times", (_, type, body) => {
    const font = calt(lookup(type, 0, body));
    expect(measureWidth(font, "A", 1000, latin)).toBe(600);
    const budget = shapingBudget(1);
    font.substitutions("latn", ["calt"])[0]!.apply([1], undefined, undefined, budget);
    expect(budget).toEqual({ operations: 0, glyphs: 16384 });
  });

  it("stops the self-nesting in each shaping mode and in each shaper", () => {
    const font = calt(lookup(5, 0, context([0, 0])));
    expect(measureWidth(font, "A A", 1000, { ...latin, shaping: "canvas" })).toBe(1450);
    expect(measureWidth(font, "A", 1000, { ...latin, shaping: "canvas", sum: "float32" })).toBe(600);
    expect(measureWidth(font, "A", 1000, { script: "arab" })).toBe(600);
    expect(measureWidth(font, "A", 1000, { script: "deva" })).toBe(600);
    expect(indicShaper(font, "deva", ["calt"])("A")).toEqual([1]);
  });

  it("stops a chain of 40 lookups that each nest the next lookup two times", () => {
    const font = calt(...repeat(39, (index) => lookup(5, 0, context([index + 1, index + 1]))), lookup(1, 0, single(1, 1)));
    expect(measureWidth(font, "A", 1000, latin)).toBe(600);
  });

  it("stops 40 lookups that each make two glyphs from one", () => {
    const font = fontOf({ gsub: substitutionTable(repeat(40, (index): [string, number] => ["ccmp", index]), repeat(40, () => lookup(2, 0, multiple(1, 1)))), gpos: null });
    const glyphs = measureWidth(font, "A", 1000, latin) / 600;
    expect(glyphs).toBeGreaterThan(8192);
    expect(glyphs).toBeLessThanOrEqual(16385);
  });

  it("stops a nested substitution that makes glyphs without end", () => {
    const font = calt(lookup(5, 0, context([1, 0, 0])), lookup(2, 0, multiple(1, 1)));
    expect(measureWidth(font, "A", 1000, latin) / 600).toBeLessThanOrEqual(16385);
  });

  it("counts each nested subtable that does not match", () => {
    const subtables = 1000;
    const wide = new Bytes().u16(1, 0, subtables, ...repeat(subtables, () => 6 + subtables * 2)).bytes(single(2, 3));
    const font = calt(lookup(5, 0, context(repeat(50, () => 1))), wide);
    const budget = shapingBudget(1);
    font.substitutions("latn", ["calt"])[0]!.apply([1], undefined, undefined, budget);
    expect(budget.operations).toBe(0);
  });

  it("shares one budget between the words of a text", () => {
    const font = calt(lookup(5, 0, context([0, 0])));
    const read = vi.spyOn(Reader.prototype, "u16");
    measureWidth(font, "A", 16, latin);
    const one = read.mock.calls.length;
    read.mockClear();
    measureWidth(font, "A ".repeat(8), 16, latin);
    expect(read.mock.calls.length).toBeLessThan(one * 1.1);
  });

  it("does not change a long text with one nested lookup for each glyph", () => {
    const font = calt(lookup(5, 0, context([1])), lookup(1, 0, single(1, 6)));
    expect(measureWidth(font, "A".repeat(20000), 1000, latin)).toBe(560 * 20000);
    expect(measureWidth(font, "A ".repeat(20000), 1000, latin)).toBe((560 + 250) * 20000);
  });

  it("measures a word of 200000 characters", () => {
    expect(measureWidth(fontOf({ gpos: null }), "A".repeat(200000), 1000, latin)).toBe(600 * 200000);
  });
});

describe("the work of the kerning contexts", () => {
  const depth = 8;
  const rule = (nested: number): Bytes => chained(repeat(30, () => nested));
  /** This function builds a kerning context of 8 levels with 30 records each. The last lookup is a SinglePos. */
  const nest = (format: number, glyph: number): Font => fontOf({ gpos: substitutionTable([["kern", 0]], [...repeat(depth, (index) => lookup(8, 0, rule(index + 1))), lookup(1, 0, new Bytes().u16(1, 8, format, 50).bytes(coverage(glyph)))]) });

  it.each([
    ["no lookup changes an advance", 0x1, 1, 0],
    ["the last lookup does not cover the glyph", 0x4, 2, 0],
    ["the last lookup applies", 0x4, 1, 1],
  ])("reads each lookup a few times when %s", (_, format, glyph, risks) => {
    const font = nest(format, glyph);
    const read = vi.spyOn(Reader.prototype, "u16");
    expect(shapingRisks(font, "A", latin)).toHaveLength(risks);
    expect(read.mock.calls.length).toBeLessThan(50000);
  });
});

describe("the work of the tables", () => {
  const withCmap = (subtable: Bytes): Uint8Array => assembleTtf(tableSet().map(([tag, body]): [string, Bytes] => [tag, tag === "cmap" ? new Bytes().u16(0, 1).u16(3, 10).u32(12).bytes(subtable) : body]));
  const groups = (...list: (readonly [start: number, end: number, glyph: number])[]): Bytes => new Bytes().u16(12, 0).u32(16 + list.length * 12, 0, list.length, ...list.flat());

  it("refuses the groups of a cmap with more code points than Unicode", () => {
    expect(() => readFont(withCmap(groups([0, 0xffffffff, 0])))).toThrow("the cmap table maps more than 1114112 code points");
    expect(() => readFont(withCmap(groups([0, 0x10ffff, 0], [0, 0, 1])))).toThrow("the cmap table maps more than 1114112 code points");
  });

  it("refuses the segments of a cmap that repeat the code points", () => {
    const count = 20;
    const segments = new Bytes().u16(4, 16 + count * 8, 0, count * 2, 0, 0, 0).u16(...repeat(count, () => 0xfffe), 0, ...repeat(count, () => 0), ...repeat(count, () => 1), ...repeat(count, () => 0));
    expect(() => readFont(withCmap(segments))).toThrow("the cmap table maps more than 1114112 code points");
  });

  it("reads the groups of a cmap in each order, and an empty group", () => {
    const font = readFont(withCmap(groups([0x42, 0x43, 2], [0x41, 0x41, 1], [0x50, 0x4f, 3])));
    expect([0x41, 0x42, 0x43, 0x4f, 0x50].map((codePoint) => font.glyph(codePoint))).toEqual([1, 2, 3, 0, 0]);
  });

  it("refuses the ranges of a coverage table with more glyphs than a font", () => {
    const ranges = new Bytes().u16(1, 6, 1).u16(2, 2, 0, 0xffff, 0, 0, 0, 0);
    expect(() => calt(lookup(1, 0, ranges)).substitutions("latn", ["calt"])[0]!.rules()).toThrow("the Coverage table has more than 65536 glyphs");
  });

  it("reads one time a kern subtable with a length that is too small", () => {
    const kern = (count: number, length: number): Bytes => new Bytes().u16(0, count).u16(0, length, 0x0001, 1, 0, 0, 0).u16(1, 2, 90);
    expect(measureWidth(fontOf({ gpos: null, kern: kern(65535, 0) }), "AV", 1000, latin)).toBe(600 + 580 + 90);
    expect(measureWidth(fontOf({ gpos: null, kern: kern(1, 0) }), "AV", 1000, latin)).toBe(600 + 580 + 90);
  });

  it("reads each kern subtable with a correct length", () => {
    const part = [0, 20, 0x0001, 1, 0, 0, 0, 1, 2, 90];
    expect(measureWidth(fontOf({ gpos: null, kern: new Bytes().u16(0, 2, ...part, ...part) }), "AV", 1000, latin)).toBe(600 + 580 + 180);
  });
});
