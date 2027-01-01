import { seedOf } from "@mark1russell7/rigor-generators";
import * as fc from "fast-check";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { Text } from "../text.ts";

/** The leaves that the summary tree got, and the calls of its functions. The mock counts them and keeps each result. */
const made = vi.hoisted(() => ({ leaves: 0, calls: 0 }));

vi.mock("@mark1russell7/collections/summary-tree", async (importOriginal) => {
  const real = await importOriginal<Record<string, unknown>>();
  const counted = (name: string, call: (...input: unknown[]) => unknown) =>
    (...input: unknown[]): unknown => {
      made.calls++;
      if (name === "of") made.leaves += (input[1] as readonly unknown[]).length;
      return call(...input);
    };
  return Object.fromEntries(Object.entries(real).map(([name, value]) => [name, typeof value === "function" ? counted(name, value as (...input: unknown[]) => unknown) : value]));
});

const widthOf = (text: string): number => 7 * text.length;

/** The labels of a page: 2,000 short texts. */
const labels = Array.from({ length: 2000 }, (_, i) => `label ${i}`);

beforeEach(() => {
  made.leaves = 0;
  made.calls = 0;
});

describe("a text makes its tree only when an operation needs it", () => {
  it("makes no node for 2,000 short texts that a page only reads", () => {
    const texts = labels.map((label) => Text.from(label, widthOf));
    expect(made).toEqual({ leaves: 0, calls: 0 });
    expect(texts.map((text) => `${text}`)).toEqual(labels);
    expect(texts.map((text) => text.length)).toEqual(labels.map((label) => label.length));
    expect(texts.map((text) => text.width)).toEqual(labels.map(widthOf));
    expect(made).toEqual({ leaves: 0, calls: 0 });
  });

  it("does not measure before the first read of the width, and measures a short text one time", () => {
    const measure = vi.fn(widthOf);
    const text = Text.from("one label", measure);
    expect(`${text}`).toBe("one label");
    expect(measure).not.toHaveBeenCalled();
    expect([text.width, text.width]).toEqual([63, 63]);
    expect(measure).toHaveBeenCalledTimes(1);
  });

  it("makes no node for a long text that a page only reads as a string", () => {
    const flat = "a long text ".repeat(500);
    const text = Text.from(flat, widthOf);
    expect([`${text}`, text.length]).toEqual([flat, flat.length]);
    expect(made).toEqual({ leaves: 0, calls: 0 });
  });

  it("makes no node for the edits of a text that stays in one leaf", () => {
    const text = Text.from("left", widthOf).concat(Text.from(" right", widthOf)).insert(4, " and").slice(1).remove(0, 1).replace(0, 1, "F");
    expect(`${text}`).toBe("Ft and right");
    expect(text.width).toBe(84);
    expect(made).toEqual({ leaves: 0, calls: 0 });
  });

  it("makes the tree one time, at the first operation that needs it", () => {
    const text = Text.from("a long text ".repeat(100), widthOf, { chunk: 16 });
    expect(made.leaves).toBe(0);
    const count = text.chunks().length;
    expect(count).toBeGreaterThan(50);
    expect(made.leaves).toBe(count);
    text.insert(3, "x");
    expect([text.width, text.height > 0]).toEqual([8400, true]);
    expect(text.chunks()).toHaveLength(count);
    expect(made.leaves).toBeLessThan(count + 4);
  });
});

describe("a text with no tree is equal to a text with its tree", () => {
  /** This function makes the tree of a text, and gives the text. */
  const built = (text: Text): Text => {
    text.chunks();
    return text;
  };

  it("gives the same strings and the same widths after the same edits", async () => {
    const word = fc.string({ unit: fc.constantFrom("a", "f", "i", " ", "\t", "😀"), maxLength: 12 });
    const edit = fc.record({ at: fc.nat(), to: fc.nat(), text: word });
    await fc.assert(
      fc.property(word, fc.array(edit, { maxLength: 6 }), fc.constantFrom(2, 5, 256), (start, edits, chunk) => {
        let lazy = Text.from(start, widthOf, { chunk });
        let eager = built(Text.from(start, widthOf, { chunk }));
        let flat = start;
        for (const { at, to, text } of edits) {
          const [low, high] = [at % (flat.length + 1), to % (flat.length + 1)].sort((x, y) => x - y) as [number, number];
          const added = Text.from(text, widthOf, { chunk });
          expect(`${lazy.slice(low, high)}`).toBe(flat.slice(low, high));
          expect(lazy.widthOf(low, high)).toBe(widthOf(flat.slice(low, high)));
          lazy = lazy.replace(low, high, text).concat(added);
          eager = built(built(eager.replace(low, high, text)).concat(built(added)));
          flat = flat.slice(0, low) + text + flat.slice(high) + text;
          expect([`${lazy}`, lazy.length, lazy.width]).toEqual([flat, flat.length, widthOf(flat)]);
          expect([`${eager}`, eager.length, eager.width]).toEqual([flat, flat.length, widthOf(flat)]);
        }
      }),
      { seed: seedOf("text/lazy") },
    );
  });

  it("joins 2,000 texts onto one text with no more measures than texts that have their trees", () => {
    const callsOf = (make: (label: string, width: (text: string) => number) => Text): number => {
      const measure = vi.fn(widthOf);
      const pieces = labels.map((_, i) => make(`label ${i % 10} `, measure));
      const joined = pieces.reduce((text, piece) => text.concat(piece));
      expect(joined.width).toBe(widthOf(`${joined}`));
      return measure.mock.calls.length;
    };
    const eager = callsOf((label, width) => {
      const text = Text.from(label, width);
      text.chunks();
      return text;
    });
    expect(callsOf((label, width) => Text.from(label, width))).toBeLessThanOrEqual(eager);
  });

  it("a join after a font loads gives the added text the widths of the new font only", () => {
    let scale = 1;
    const width = (text: string): number => scale * text.length;
    const word = "internationalization office ";
    const [old, added] = [Text.from(word, width, { chunk: 16 }), Text.from(word, width, { chunk: 16 })];
    expect(old.width).toBe(word.length);
    scale = 2;
    old.concat(added);
    expect(added.width).toBe(2 * word.length);
  });

  it("measures again after a font loads, also when a text of the old font is in the memory", () => {
    let scale = 1;
    const width = (text: string): number => scale * text.length;
    const flat = "the office of the fish ".repeat(10);
    const [first, second] = [Text.from(flat, width, { chunk: 16 }), Text.from(flat, width, { chunk: 16 })];
    expect(first.width).toBe(flat.length);
    scale = 2;
    expect(second.width).toBe(2 * flat.length);
    expect(second.insert(5, "x y").width).toBe(2 * (flat.length + 3));
    // A width that a page has read does not change
    expect(first.width).toBe(flat.length);
  });
});
