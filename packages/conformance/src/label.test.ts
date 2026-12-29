import { describe, expect, it } from "vitest";
import { expectedLines, labelOrder, narrowLines, scoreLabelLines, scoreLabelOrder } from "./label.ts";
import { parseTests } from "./parse.ts";

/** Tests in the format of `LineBreakTest.txt`: a no-break space, a hyphen, two spaces, a line feed, CJK characters and white space alone. */
const lines = parseTests(`÷ 0061 × 00A0 × 0062 × 0020 ÷ 0063 ÷
÷ 0061 × 002D ÷ 0062 ÷
÷ 0061 × 0020 × 0020 ÷ 0062 ÷
÷ 0061 × 000A ÷ 0062 ÷
÷ 65E5 ÷ 672C ÷
÷ 0020 ÷
`);

/** Tests in the format of `BidiCharacterTest.txt`, with the results of the rules by hand. */
const orders = `
0061 0028 0062 0029 0063;0;0;0 0 0 0 0;0 1 2 3 4
0061 0028 0062 0029 0063;1;1;2 2 2 2 2;0 1 2 3 4
05D0 0028 05D1 0029 05D2;0;0;1 1 1 1 1;4 3 2 1 0
05D0 0028 05D1 0029 05D2;2;1;1 1 1 1 1;4 3 2 1 0
0061 0020 05D0 05D1 0020 0062;2;0;0 0 1 1 0 0;0 1 3 2 4 5
05D0 0020 0031 0032 0020 0061;2;1;1 1 2 2 1 2;5 4 2 3 1 0
0061 202B 05D0 202C 0062;0;0;0 x 1 x 0;0 2 4
0061 2067 05D0 0062 2069 0063;0;0;0 0 1 2 0 0;0 1 3 2 4 5`;

describe("the lines of a layout", () => {
  it("are the texts between the breaks of the file, with the white space collapsed", () => {
    expect(lines.map(expectedLines)).toEqual([["a\u00a0b", "c"], ["a-", "b"], ["a", "b"], ["a", "b"], ["日", "本"], []]);
    expect(scoreLabelLines(lines)).toEqual({ tests: 6, passed: 6, failures: [] });
  });

  it("fail for a layout that breaks at white space only", () => {
    const score = scoreLabelLines(lines, (text) => text.split(/[ \n]+/u).filter((word) => word !== ""));
    expect(score.passed).toBe(4);
    expect(score.failures[0]).toEqual({ line: 2, input: "÷ 0061 × 002D ÷ 0062 ÷", expected: '["a-","b"]', actual: '["a-b"]' });
  });

  it("have no empty line for a text of white space", () => {
    expect(narrowLines(" \n")).toEqual([]);
  });
});

describe("the visual order of a layout", () => {
  it("is the order of the file", () => {
    expect(scoreLabelOrder(orders)).toEqual({ tests: 8, passed: 8, failures: [] });
  });

  it("has no test for a line whose white space collapses", () => {
    expect(scoreLabelOrder("0061 0020 0020 0062;0;0;0 0 0 0;0 1 2 3\n0061;0;0;0;0")).toEqual({ tests: 1, passed: 1, failures: [] });
  });

  it("has no level for a soft hyphen in a text with no right-to-left character", () => {
    expect(labelOrder("a\u00adb", "auto")).toEqual({ text: "a\u00adb", levels: "0 x 0", order: "0 2", paragraph: 0 });
  });

  it("fails for a layout that gives the logical order", () => {
    const score = scoreLabelOrder(orders, (text) => ({ ...labelOrder(text, "ltr"), order: [...text].map((_, index) => index).join(" ") }));
    expect(score.passed).toBe(1);
    expect(score.failures.find((failure) => failure.line === 4)).toMatchObject({ expected: "0;1 1 1 1 1;4 3 2 1 0", actual: "0;1 1 1 1 1;0 1 2 3 4" });
  });
});
