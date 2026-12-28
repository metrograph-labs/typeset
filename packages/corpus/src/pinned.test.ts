import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { NoRead, pinnedClient, type PinnedClient } from "polite-crawler/pinned";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { assetUrl, gatesOf, isPinFault, openPinned, pinnedGates, pinnedManifest, releaseStore, sha256Of, type OpenOptions, type PinnedFile, type PinnedGate, type PinnedManifest } from "./pinned.ts";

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

const down: Answer = { status: 503, body: "" };
const absent: Answer = { status: 404, body: "" };

/** This function gives a pinned file with the bytes of `text`. Its URL is the mirror, which no gate can ask. */
const fileOf = (name: string, text: string, group: string): PinnedFile => ({ name, url: `https://mirror.example/${name}`, sha256: sha256Of(new TextEncoder().encode(text)), bytes: Buffer.byteLength(text), group });

const lists: PinnedManifest = {
  schema: "pinned/1",
  repository: "example/repo",
  store: "pinned-files",
  files: [fileOf("one.txt", "the first file\n", "en-us-lists"), fileOf("two.txt", "the second file\n", "en-us-lists"), fileOf("other.txt", "a file of another gate\n", "fonts")],
};
const [one, two] = lists.files.map((file) => assetUrl(lists, file)) as [string, string, string];
const first: Answer = { status: 200, body: "the first file\n" };
const second: Answer = { status: 200, body: "the second file\n" };

describe("openPinned", () => {
  let folder = "";
  let log: string[] = [];
  beforeEach(() => {
    folder = mkdtempSync(join(tmpdir(), "pinned-"));
    log = [];
  });
  afterEach(() => rmSync(folder, { recursive: true, force: true }));

  const optionsOf = (client: PinnedClient, noRead: "warn" | "fail" = "warn", manifest = lists): OpenOptions => ({
    title: "Train en-us",
    noRead,
    manifest,
    client,
    record: join(folder, "out", "no-read.json"),
    outputs: { log: (line) => void log.push(line), summary: join(folder, "summary.md") },
    exit: (code) => {
      throw new Ended(code);
    },
  });
  const files = (): string => join(folder, "files");

  it("gets the files of the gate from the store only, and keeps them in the folder", async () => {
    const { client, asked } = fakeClient({ [one]: [first], [two]: [second] });
    const pinned = await openPinned("hyphen-train", files(), optionsOf(client));
    expect(asked).toEqual([one, two]);
    expect(pinned.restored).toEqual(["one.txt", "two.txt"]);
    expect(pinned.read("one.txt").toString("utf8")).toBe("the first file\n");
    expect(readFileSync(join(files(), "two.txt"), "utf8")).toBe("the second file\n");
    expect(pinned.line).toMatch(/^Train en-us: 2 pinned files are correct\. 2 came from the store pinned-files, and 0 from the folder\./u);
    expect(log).toEqual([]);
  });

  it("sends no request for a file with the pinned bytes, and it replaces a file with other bytes", async () => {
    mkdirSync(files());
    writeFileSync(join(files(), "one.txt"), "the first file\n");
    writeFileSync(join(files(), "two.txt"), "old bytes");
    const { client, asked } = fakeClient({ [two]: [second] });
    const pinned = await openPinned("hyphen-train", files(), optionsOf(client));
    expect(asked).toEqual([two]);
    expect(pinned.read("two.txt").toString("utf8")).toBe("the second file\n");
  });

  it("repeats a request to a store that is down for a moment", async () => {
    const { client, asked } = fakeClient({ [one]: [down, down, first], [two]: [second] });
    await openPinned("hyphen-train", files(), optionsOf(client));
    expect(asked).toEqual([one, one, one, two]);
  });

  it("ends with 0, a warning and a record when the store is down and the gate accepts no read", async () => {
    const { client, asked } = fakeClient({ [one]: [down] });
    await expect(openPinned("hyphen-train", files(), optionsOf(client))).rejects.toMatchObject({ code: 0 });
    expect(asked).toEqual([one, one, one]);
    expect(log.join("\n")).toMatch(/^::warning title=Train en-us.*no read/u);
    expect(readFileSync(join(folder, "summary.md"), "utf8")).toContain("one.txt");
    expect(JSON.parse(readFileSync(join(folder, "out", "no-read.json"), "utf8"))).toMatchObject({ schema: "typeset-no-read/1", file: "one.txt", tries: { length: 3 } });
  });

  it("ends with 1 and an error when the store is down and the gate needs the files", async () => {
    const { client } = fakeClient({ [one]: [new Error("connect time-out")] });
    await expect(openPinned("hyphen-train", files(), optionsOf(client, "fail"))).rejects.toMatchObject({ code: 1 });
    expect(log.join("\n")).toMatch(/^::error title=Train en-us/u);
  });

  it.each([
    ["has no such file", absent],
    ["gives other bytes", { status: 200, body: "other bytes" } satisfies Answer],
  ])("ends with 1 when the store %s, also for a gate that accepts no read", async (_name, answer) => {
    const { client, asked } = fakeClient({ [one]: [answer], [two]: [second] });
    await expect(openPinned("hyphen-train", files(), optionsOf(client))).rejects.toMatchObject({ code: 1 });
    expect(asked.every((url) => url === one)).toBe(true);
    expect(existsSync(join(files(), "one.txt"))).toBe(false);
  });

  it("refuses a file of another gate, and bytes that changed after the check", async () => {
    const { client } = fakeClient({ [one]: [first], [two]: [second] });
    const pinned = await openPinned("hyphen-train", files(), optionsOf(client));
    expect(() => pinned.read("other.txt")).toThrow("other.txt is not a pinned file of the gate hyphen-train");
    writeFileSync(join(files(), "one.txt"), "a new text");
    expect(() => pinned.read("one.txt")).toThrow("one.txt changed after the check of its SHA-256");
  });

  it("does not hide an error that is not a no read", async () => {
    const { client } = fakeClient({ [one]: [first], [two]: [second] });
    writeFileSync(files(), "");
    await expect(openPinned("hyphen-train", files(), optionsOf(client))).rejects.not.toBeInstanceOf(Ended);
  });

  // The names, the groups and the store are those of the repository. Only the bytes are small, so the test needs no network.
  it.each(Object.keys(pinnedGates) as PinnedGate[])("gives the gate %s each of its files with each mirror out of reach", async (gate) => {
    const real = pinnedManifest();
    const manifest = { ...real, files: real.files.map((file) => fileOf(file.name, `bytes of ${file.name}`, file.group)) };
    const { client, asked } = fakeClient(Object.fromEntries(manifest.files.map((file) => [assetUrl(manifest, file), [{ status: 200, body: `bytes of ${file.name}` }]])));
    const expected = manifest.files.filter((file) => pinnedGates[gate].groups.includes(file.group));
    const pinned = await openPinned(gate, files(), optionsOf(client, "fail", manifest));
    expect(expected.length).toBeGreaterThan(0);
    expect(asked.toSorted()).toEqual(expected.map((file) => assetUrl(manifest, file)).toSorted());
    for (const file of expected) expect(pinned.read(file.name).toString("utf8")).toBe(`bytes of ${file.name}`);
  });
});

describe("pinned.json", () => {
  it("has 32 files, each with a gate, and each gate has files", () => {
    const { files } = pinnedManifest();
    expect(files.length).toBe(32);
    expect(files.filter((file) => gatesOf(file).length === 0)).toEqual([]);
    expect((Object.keys(pinnedGates) as PinnedGate[]).filter((gate) => !files.some((file) => gatesOf(file).includes(gate)))).toEqual([]);
  });

  it("gives an asset of this repository for each file, and not the mirror of the file", () => {
    const manifest = pinnedManifest();
    const urls = manifest.files.map((file) => assetUrl(manifest, file));
    expect(new Set(urls).size).toBe(32);
    for (const url of urls) expect(url).toMatch(/^https:\/\/github\.com\/metrograph-labs\/typeset\/releases\/download\/pinned-files\/[0-9a-f]{16}-/u);
  });
});

describe("releaseStore", () => {
  it("only reads, and it refuses an asset that the manifest does not have", async () => {
    const store = releaseStore(lists, fakeClient({}).client);
    await expect(store.assets()).rejects.toThrow("a gate only reads the store");
    await expect(store.download(["0000-x"], tmpdir())).rejects.toThrow("0000-x is not an asset of pinned.json");
  });
});

describe("isPinFault", () => {
  it("reads the last try only, and a refusal of the store is not a fault of the pin", () => {
    const read = (...results: string[]): boolean => isPinFault(new NoRead("f", results.map((result) => ({ url: one, result }))));
    expect(read("404 Not Found", "503 Service Unavailable")).toBe(false);
    expect(read("403 Forbidden")).toBe(false);
    expect(read("503 Service Unavailable", "410 Gone")).toBe(true);
    expect(read()).toBe(false);
  });
});
