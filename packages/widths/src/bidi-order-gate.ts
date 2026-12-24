/**
 * The gate lines of the bidi order read (T13b, T13d). Each browser has two reads, so each read of each browser is one case.
 * A mismatch in Chromium is an error, because the canvas model of `./fonts` follows Blink. A mismatch in Firefox or WebKit
 * is a warning. A missing browser is a no-read, and a no-read is not a pass. The gate records hold the same cases.
 */
import { gateLine, type GateLine, type GateRecordCase } from "@mark1russell7/rigor-bench";
import { readNames, type BrowserOrder } from "./bidi-order.ts";

/** The record of one browser, or undefined when its job wrote no record. */
export type BrowserRecord = readonly [browser: string, record: BrowserOrder | undefined];

/** One case of a gate line: a read of a browser, its outcome and the text of a miss. */
interface ReadCase {
  readonly case: string;
  readonly outcome: string;
  readonly miss: string | undefined;
  /** The count of the texts that do not match, or undefined with no record. */
  readonly misses: number | undefined;
}

/** This function gives the cases of a list of browsers: one case for each read. */
function casesOf(records: readonly BrowserRecord[]): ReadCase[] {
  return records.flatMap(([browser, record]) =>
    readNames.map((read): ReadCase => {
      const name = `${browser} ${read}`;
      if (record === undefined) return { case: name, outcome: "no read", miss: `${name}: no record`, misses: undefined };
      const { matched, texts } = record[read];
      return { case: name, outcome: matched === texts ? "pass" : "beyond", miss: matched === texts ? undefined : `${name}: ${matched} of ${texts}`, misses: texts - matched };
    }),
  );
}

/** This function gives the gate line of a list of browsers, or undefined when each read of each browser matched each text. */
function lineOf(records: readonly BrowserRecord[], title: string, enforced: boolean): GateLine | undefined {
  const cases = casesOf(records);
  const reason = cases.flatMap((item) => (item.miss === undefined ? [] : [item.miss])).join(", ");
  return gateLine(cases.map((item) => ({ case: item.case, outcome: item.outcome })), { title, enforced, reason });
}

const blinkTitle = "Bidi order in Chromium";
const othersTitle = "Bidi order in Firefox and WebKit";

/** This function divides the browsers into Chromium, which the gate enforces, and the browsers that only report. */
function orderGroups(records: readonly BrowserRecord[]): { readonly blink: readonly BrowserRecord[]; readonly others: readonly BrowserRecord[] } {
  return { blink: records.filter(([browser]) => browser === "chromium"), others: records.filter(([browser]) => browser !== "chromium") };
}

/** This function gives the two gate lines: the enforced line of Chromium and the line of Firefox and WebKit that only reports. */
export function orderGateLines(records: readonly BrowserRecord[]): { readonly blink: GateLine | undefined; readonly others: GateLine | undefined } {
  const { blink, others } = orderGroups(records);
  return { blink: lineOf(blink, blinkTitle, true), others: lineOf(others, othersTitle, false) };
}

/** One gate record of the bidi order read: the parts that the command gives to `gateRecord`. */
export interface OrderRecord {
  readonly gate: string;
  readonly title: string;
  readonly enforced: boolean;
  readonly cases: readonly GateRecordCase[];
}

/** This function gives the two gate records, also for a pass. The value of a case is the count of the texts that do not match. */
export function orderGateRecords(records: readonly BrowserRecord[]): OrderRecord[] {
  const { blink, others } = orderGroups(records);
  const cases = (group: readonly BrowserRecord[]): GateRecordCase[] =>
    casesOf(group).map(({ case: id, outcome, misses }) => ({ case: id, outcome, ...(misses !== undefined && { value: misses }), limit: 0, unit: "texts" }));
  return [
    { gate: "bidi-order-chromium", title: blinkTitle, enforced: true, cases: cases(blink) },
    { gate: "bidi-order-others", title: othersTitle, enforced: false, cases: cases(others) },
  ];
}
