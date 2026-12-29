import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { readGateRecord, writeGateLine } from "@mark1russell7/rigor-bench";
import { describe, expect, it } from "vitest";
import { allArms, bidiProbeCases, bidiProbeGate, noReadGates, scoreAll, type ArmFile } from "./score.ts";
import { sequenceEntries } from "./sequences.ts";

describe("the no-read lines of the fonts scorer", () => {
  it("gives one warning line for each prediction when no arm has a file, with each outcome a no-read", () => {
    const predictions = scoreAll(new Map());
    const gates = noReadGates(predictions);
    expect(gates.map((gate) => gate.title)).toEqual(Object.keys(predictions).map((id) => `Fonts ${id}`));
    for (const gate of gates) {
      expect(gate.level).toBe("warning");
      expect(gate.noReads.count).toBe(gate.total);
    }
  });

  it("gives no line for a detail with a value of each arm", () => {
    expect(noReadGates({ p: [{ outcome: "a", holds: true, detail: "linux-1: 0.125; macos-2: none" }] })).toEqual([]);
  });

  it("finds a no-read inside a list of arms and a NaN value, and names their details", () => {
    const [gate, ...rest] = noReadGates({
      p: [
        { outcome: "a", holds: false, detail: "linux-1: 0.1; macos-2: no file" },
        { outcome: "b", holds: false, detail: "han NaN" },
        { outcome: "c", holds: true, detail: "linux-1: 0.2" },
      ],
    });
    expect(rest).toEqual([]);
    expect(gate?.noReads.cases).toEqual(["a", "b"]);
    expect(gate?.total).toBe(3);
    expect(gate?.text).toContain("linux-1: 0.1; macos-2: no file");
    expect(gate?.text).toContain("b: han NaN");
  });

  it("writes a warning annotation that escapes the characters that end a GitHub annotation", () => {
    const logged: string[] = [];
    const [gate] = noReadGates({ p: [{ outcome: "a", holds: false, detail: "no file, 5%\nx" }] });
    writeGateLine(gate, { log: (line) => logged.push(line), summary: undefined });
    expect(logged).toHaveLength(1);
    expect(logged[0]?.startsWith("::warning title=Fonts p%3A no read (report only)")).toBe(true);
    expect(logged[0]).toContain("5%25");
    expect(logged[0]).not.toContain("\n");
  });
});

describe("the bidi probe gate of T13c", () => {
  const ids = sequenceEntries.filter((entry) => entry.group === "bidi").map((entry) => entry.id);
  const arm = (offset: (id: string) => number): ArmFile => ({ sequenceProbe: ids.map((id) => ({ id, canvas: 100 + offset(id), model: 100 })) }) as unknown as ArmFile;

  it("passes when each arm has each text within 0.5 px", () => {
    expect(ids).toHaveLength(36);
    expect(bidiProbeGate(new Map(allArms.map((name) => [name, arm(() => 0.5)])))).toBeUndefined();
  });

  it("gives an enforced block that names the arm and the text beyond 0.5 px", () => {
    const files = new Map(allArms.map((name) => [name, arm((id) => (name === "macos-2" && id === ids[3] ? -0.75 : 0))]));
    const gate = bidiProbeGate(files);
    expect(gate?.level).toBe("error");
    expect(gate?.blocks.cases).toEqual(["macos-2"]);
    expect(gate?.text).toContain(`${ids[3]} -0.750`);
  });

  it("gives a no-read for an arm with no file or with a missing row", () => {
    const files = new Map<string, ArmFile>(allArms.filter((name) => name !== "linux-1").map((name) => [name, arm(() => 0)]));
    files.set("windows-1", { sequenceProbe: [] } as unknown as ArmFile);
    const gate = bidiProbeGate(files);
    expect(gate?.level).toBe("error");
    expect(gate?.noReads.cases).toEqual(["linux-1", "windows-1"]);
  });

  it("keeps the largest distance of each arm for the gate record, also for a pass", () => {
    const files = new Map(allArms.map((name) => [name, arm((id) => (name === "macos-2" && id === ids[3] ? -0.75 : 0.25))]));
    files.delete("linux-1");
    const cases = bidiProbeCases(files);
    expect(cases).toHaveLength(allArms.length);
    expect(cases.find((item) => item.case === "linux-1")).toEqual({ case: "linux-1", outcome: "no read" });
    expect(cases.find((item) => item.case === "macos-2")).toEqual({ case: "macos-2", outcome: "beyond", value: 0.75, limit: 0.5, unit: "px" });
    expect(cases.find((item) => item.case === "windows-1")).toEqual({ case: "windows-1", outcome: "pass", value: 0.25, limit: 0.5, unit: "px" });
  });

  it("writes the gate record of the command", () => {
    const folder = mkdtempSync(join(tmpdir(), "fonts-score-"));
    try {
      const script = fileURLToPath(new URL("./score.ts", import.meta.url));
      // The empty folder gives tables with no read. They do not go to the summary of the test job
      const { GITHUB_STEP_SUMMARY: _summary, GITHUB_OUTPUT: _output, ...env } = process.env;
      const run = spawnSync(process.execPath, [script, folder, "--out", join(folder, "outcomes.json")], { encoding: "utf8", env: { ...env, GATE_RECORD_DIR: join(folder, "gates") } });
      const kept = readGateRecord(JSON.parse(readFileSync(join(folder, "gates", "fonts-bidi-probe.json"), "utf8")));
      expect(run.status, run.stderr).toBe(1);
      expect([kept?.outcome, kept?.enforced, kept?.cases.length]).toEqual(["no read", true, allArms.length]);
    } finally {
      rmSync(folder, { recursive: true, force: true });
    }
  });
});
