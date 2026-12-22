import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { NoRead, pinnedClient, type PinnedClient } from "polite-crawler/pinned";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { isPinFault, pinnedReader, sha256Of, type ReaderOptions } from "./pinned.ts";

const text = "the pinned bytes\n";
const good = new TextEncoder().encode(text);
const sha = sha256Of(good);
const statusTexts: Record<number, string> = { 200: "OK", 403: "Forbidden", 404: "Not Found", 503: "Service Unavailable" };

/** One answer of the fake host: a status with a body, or a failed connection. */
type Answer = { readonly status: number; readonly body: string } | Error;

/** The end of the command, which the fake `exit` throws. */
class Ended extends Error {
  readonly code: number;
  constructor(code: number) {
    super(`the command ended with ${code}`);
    this.code = code;
  }
}

/** This function gives a client with no network and no real wait. Each URL gives its answers in turn, and then its last answer again. */
function fakeClient(answers: Readonly<Record<string, readonly Answer[]>>): { readonly client: PinnedClient; readonly asked: string[] } {
  const asked: string[] = [];
  let now = 0;
  const clock = { now: () => now, sleep: async (ms: number) => void (now += ms) };
  const { pace } = pinnedClient({ userAgent: "test/1.0", clock });
  const transport: PinnedClient["transport"] = async ({ url }) => {
    const turn = asked.filter((one) => one === url).length;
    asked.push(url);
    const list = answers[url] ?? [new Error(`no answer for ${url}`)];
    const answer = list[Math.min(turn, list.length - 1)]!;
    if (answer instanceof Error) throw answer;
    return { status: answer.status, statusText: statusTexts[answer.status] ?? "", headers: {}, body: "", bytes: new TextEncoder().encode(answer.body) };
  };
  return { client: { pace, transport }, asked };
}

const origin = "https://origin.example/f";
const mirror = "https://mirror.example/f";
const source = { url: origin, mirrors: [mirror], sha256: sha };
const down: Answer = { status: 503, body: "Temporarily Down for Maintenance" };
const right: Answer = { status: 200, body: text };
const other: Answer = { status: 200, body: "other bytes" };

describe("pinnedReader", () => {
  let folder = "";
  let log: string[] = [];
  beforeEach(() => {
    folder = mkdtempSync(join(tmpdir(), "pinned-"));
    log = [];
  });
  afterEach(() => rmSync(folder, { recursive: true, force: true }));

  const optionsOf = (client: PinnedClient, gate: boolean): ReaderOptions => ({
    title: "Unicode conformance",
    gate,
    client,
    record: join(folder, "out", "record.json"),
    stepOutput: join(folder, "step-output"),
    outputs: { log: (line) => void log.push(line), summary: join(folder, "summary.md") },
    exit: (code) => {
      throw new Ended(code);
    },
  });

  it("repeats a request to a host that is down for a moment, and keeps the bytes in the folder", async () => {
    const { client, asked } = fakeClient({ [origin]: [down, down, right] });
    const bytes = await pinnedReader(folder, optionsOf(client, true))("f.txt", { url: origin, sha256: sha });
    expect(bytes.toString("utf8")).toBe(text);
    expect(asked).toEqual([origin, origin, origin]);
    expect(readFileSync(join(folder, "f.txt"), "utf8")).toBe(text);
    expect(log).toEqual([]);
    expect(existsSync(join(folder, "step-output"))).toBe(false);
  });

  it("asks the mirror first, and the origin after wrong bytes of the mirror", async () => {
    const { client, asked } = fakeClient({ [mirror]: [other], [origin]: [right] });
    const bytes = await pinnedReader(folder, optionsOf(client, true))("f.txt", source);
    expect(bytes.toString("utf8")).toBe(text);
    expect(asked).toEqual([mirror, origin]);
  });

  it("sends no request when the folder has the pinned bytes", async () => {
    writeFileSync(join(folder, "f.txt"), good);
    const { client, asked } = fakeClient({});
    expect((await pinnedReader(folder, optionsOf(client, true))("f.txt", source)).toString("utf8")).toBe(text);
    expect(asked).toEqual([]);
  });

  it("ends a gate with 0, a warning, a record and a step output when each host is down", async () => {
    const { client, asked } = fakeClient({ [mirror]: [down], [origin]: [new Error("connect time-out")] });
    await expect(pinnedReader(folder, optionsOf(client, true))("f.txt", source)).rejects.toMatchObject({ code: 0 });
    expect(asked).toEqual([mirror, mirror, mirror, origin, origin, origin]);
    expect(log.join("\n")).toMatch(/^::warning title=Unicode conformance.*no read/u);
    expect(log.join("\n")).toContain("503 Service Unavailable");
    expect(readFileSync(join(folder, "summary.md"), "utf8")).toContain("f.txt");
    expect(JSON.parse(readFileSync(join(folder, "out", "record.json"), "utf8"))).toMatchObject({ schema: "typeset-no-read/1", file: "f.txt", tries: { length: 6 } });
    expect(readFileSync(join(folder, "step-output"), "utf8")).toBe("no-read=true\n");
  });

  it("ends a command that is not a gate with 1 and an error when each host is down", async () => {
    const { client } = fakeClient({ [mirror]: [down], [origin]: [down] });
    await expect(pinnedReader(folder, optionsOf(client, false))("f.txt", source)).rejects.toMatchObject({ code: 1 });
    expect(log.join("\n")).toMatch(/^::error title=Unicode conformance/u);
  });

  it("ends a gate with 1 when the origin gives other bytes or no such file: the pin is wrong", async () => {
    for (const answer of [other, { status: 404, body: "" }]) {
      const { client } = fakeClient({ [mirror]: [down], [origin]: [answer] });
      await expect(pinnedReader(folder, optionsOf(client, true))("f.txt", source)).rejects.toMatchObject({ code: 1 });
    }
  });

  it("does not hide an error that is not a no read", async () => {
    const { client } = fakeClient({ [origin]: [right] });
    writeFileSync(join(folder, "file"), "");
    await expect(pinnedReader(join(folder, "file"), optionsOf(client, true))("f.txt", { url: origin, sha256: sha })).rejects.not.toBeInstanceOf(Ended);
  });
});

describe("isPinFault", () => {
  it("reads the last source only, and a refusal of the origin is not a fault of the pin", () => {
    const read = (...results: string[]): boolean => isPinFault(new NoRead("f", results.map((result) => ({ url: origin, result }))));
    expect(read("404 Not Found", "503 Service Unavailable")).toBe(false);
    expect(read("403 Forbidden")).toBe(false);
    expect(read("503 Service Unavailable", "410 Gone")).toBe(true);
    expect(read()).toBe(false);
  });
});
