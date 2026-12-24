import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { readGateRecord } from "@mark1russell7/rigor-bench";
import { afterEach, describe, expect, it } from "vitest";
import { compareOrders, orderCase, type BrowserOrder } from "./bidi-order.ts";
import { orderGateLines, orderGateRecords } from "./bidi-order-gate.ts";

const cases = [orderCase("aבג"), orderCase("ab")];
const good = compareOrders(cases, [[0, 2, 1], [0, 1]]);
const bad = compareOrders(cases, [[0, 1, 2], [0, 1]]);
const record = (browser: string, spans = good, range = good): BrowserOrder => ({ browser, version: "1", range, spans });

describe("orderGateLines", () => {
  it("gives no line when each read of each browser matches", () => {
    expect(orderGateLines([["chromium", record("chromium")], ["firefox", record("firefox")], ["webkit", record("webkit")]])).toEqual({ blink: undefined, others: undefined });
  });

  it("gives an error for a span mismatch in Chromium", () => {
    const lines = orderGateLines([["chromium", record("chromium", bad)], ["webkit", record("webkit")]]);
    expect(lines.blink).toMatchObject({ level: "error", outcome: "block", reason: "chromium spans: 1 of 2" });
    expect(lines.blink!.blocks.cases).toEqual(["chromium spans"]);
    expect(lines.others).toBeUndefined();
  });

  it("gives an error for a range mismatch in Chromium", () => {
    expect(orderGateLines([["chromium", record("chromium", good, bad)]]).blink?.blocks.cases).toEqual(["chromium range"]);
  });

  it("gives only a warning for a mismatch in WebKit", () => {
    const lines = orderGateLines([["chromium", record("chromium")], ["webkit", record("webkit", bad, bad)]]);
    expect(lines.blink).toBeUndefined();
    expect(lines.others).toMatchObject({ level: "warning", reason: "webkit range: 1 of 2, webkit spans: 1 of 2" });
  });

  it("gives a no-read for a browser with no record", () => {
    const lines = orderGateLines([["chromium", undefined], ["firefox", record("firefox")]]);
    expect(lines.blink).toMatchObject({ level: "error", outcome: "no read" });
    expect(lines.blink!.noReads.cases).toEqual(["chromium range", "chromium spans"]);
  });
});

describe("orderGateRecords", () => {
  it("keeps each read of a pass, and only the record of Chromium is enforced", () => {
    const [blink, others] = orderGateRecords([["chromium", record("chromium")], ["webkit", record("webkit", bad)]]);
    expect(blink).toMatchObject({ gate: "bidi-order-chromium", enforced: true });
    expect(blink!.cases[0]).toEqual({ case: "chromium range", outcome: "pass", value: 0, limit: 0, unit: "texts" });
    expect(others).toMatchObject({ gate: "bidi-order-others", enforced: false });
    expect(others!.cases[1]).toEqual({ case: "webkit spans", outcome: "beyond", value: 1, limit: 0, unit: "texts" });
  });
});

describe("the command that joins the records", () => {
  const folder = mkdtempSync(join(tmpdir(), "bidi-order-"));
  afterEach(() => rmSync(folder, { recursive: true, force: true }));

  it("writes the two gate records for a pass", () => {
    for (const browser of ["chromium", "firefox", "webkit"]) {
      mkdirSync(join(folder, `bidi-order-${browser}`));
      writeFileSync(join(folder, `bidi-order-${browser}`, "bidi-order.json"), JSON.stringify(record(browser)));
    }
    const script = fileURLToPath(new URL("./bidi-order-merge.ts", import.meta.url));
    const run = spawnSync(process.execPath, [script, "--records", folder, "--out", join(folder, "out.json")], { encoding: "utf8", env: { ...process.env, GATE_RECORD_DIR: join(folder, "gates") } });
    expect(run.status, run.stderr).toBe(0);
    const kept = ["bidi-order-chromium", "bidi-order-others"].map((id) => readGateRecord(JSON.parse(readFileSync(join(folder, "gates", `${id}.json`), "utf8"))));
    expect(kept.map((item) => [item?.gate, item?.outcome, item?.cases.length])).toEqual([["bidi-order-chromium", "pass", 2], ["bidi-order-others", "pass", 4]]);
  });
});
