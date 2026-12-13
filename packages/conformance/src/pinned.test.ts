import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Exchange, Pace, Reply, Transport } from "polite-crawler/api";
import { HostScheduler, type Clock } from "polite-crawler/politeness";
import { afterEach, describe, expect, it } from "vitest";
import { downloadPinned, isNoRead, NoRead, pinnedBytes, sha256Of, type PinnedSource } from "./pinned.ts";

const bytes = new TextEncoder().encode("abase\nabash\n");
const other = new TextEncoder().encode("a different file\n");
const source: PinnedSource = {
  url: "https://origin.example/list.txt",
  sha256: sha256Of(bytes),
  mirrors: ["https://mirror-a.example/list.txt", "https://mirror-b.example/list.txt"],
};

/** A clock that does not wait: a sleep moves the time forward at once. */
function fakePace(): { readonly pace: Pace; readonly clock: { time: number } } {
  const state = { time: 0 };
  const clock: Clock = {
    now: () => state.time,
    sleep: async (ms) => {
      state.time += ms;
    },
  };
  return { pace: { scheduler: new HostScheduler(clock, 2), now: clock.now, random: () => 0 }, clock: state };
}

const reply = (status: number, body?: Uint8Array, headers: Readonly<Record<string, string>> = {}): Reply => ({
  status,
  statusText: "",
  headers,
  body: "",
  ...(body === undefined ? {} : { bytes: body }),
});

/** A transport that gives the next answer of each URL, and records each request. */
function scripted(answers: Readonly<Record<string, readonly (Reply | Error)[]>>): { readonly transport: Transport; readonly requests: string[] } {
  const requests: string[] = [];
  const next = new Map<string, number>();
  const transport: Transport = async (exchange: Exchange) => {
    requests.push(exchange.url);
    expect(exchange.read).toBe("bytes");
    const list = answers[exchange.url] ?? [];
    const index = next.get(exchange.url) ?? 0;
    next.set(exchange.url, index + 1);
    const answer = list[Math.min(index, list.length - 1)];
    if (answer === undefined) return reply(404);
    if (answer instanceof Error) throw answer;
    return answer;
  };
  return { transport, requests };
}

describe("downloadPinned", () => {
  it("takes the bytes of the first mirror and sends no other request", async () => {
    const { transport, requests } = scripted({ [source.mirrors![0]!]: [reply(200, bytes)] });
    expect(await downloadPinned("list.txt", source, { pace: fakePace().pace, transport })).toEqual(bytes);
    expect(requests).toEqual([source.mirrors![0]]);
  });

  it("tries a source again after a 503, after the backoff of the host, then goes to the next source", async () => {
    const { pace, clock } = fakePace();
    const { transport, requests } = scripted({
      [source.mirrors![0]!]: [reply(503)],
      [source.mirrors![1]!]: [reply(503), reply(200, bytes)],
    });
    expect(await downloadPinned("list.txt", source, { pace, transport })).toEqual(bytes);
    expect(requests).toEqual([source.mirrors![0], source.mirrors![0], source.mirrors![0], source.mirrors![1], source.mirrors![1]]);
    expect(clock.time).toBeGreaterThan(0);
  });

  it("tries a source again when the request gives no answer", async () => {
    const { transport, requests } = scripted({ [source.mirrors![0]!]: [new TypeError("fetch failed"), reply(200, bytes)] });
    expect(await downloadPinned("list.txt", source, { pace: fakePace().pace, transport })).toEqual(bytes);
    expect(requests).toEqual([source.mirrors![0], source.mirrors![0]]);
  });

  it("goes to the next source at once after a 404", async () => {
    const { transport, requests } = scripted({ [source.mirrors![1]!]: [reply(200, bytes)] });
    expect(await downloadPinned("list.txt", source, { pace: fakePace().pace, transport })).toEqual(bytes);
    expect(requests).toEqual([source.mirrors![0], source.mirrors![1]]);
  });

  it("follows a redirect to another host, and the redirect is not a try", async () => {
    const moved = "https://files.example/list.txt";
    const { transport, requests } = scripted({
      [source.mirrors![0]!]: [reply(307, undefined, { location: moved })],
      [moved]: [reply(503), reply(503), reply(200, bytes)],
    });
    expect(await downloadPinned("list.txt", source, { pace: fakePace().pace, transport })).toEqual(bytes);
    expect(requests).toEqual([source.mirrors![0], moved, moved, moved]);
  });

  it("does not follow a redirect to a scheme that is not HTTP", async () => {
    const { transport, requests } = scripted({
      [source.mirrors![0]!]: [reply(302, undefined, { location: "ftp://files.example/list.txt" })],
      [source.mirrors![1]!]: [reply(200, bytes)],
    });
    expect(await downloadPinned("list.txt", source, { pace: fakePace().pace, transport })).toEqual(bytes);
    expect(requests).toEqual([source.mirrors![0], source.mirrors![1]]);
  });

  it("refuses bytes with a different SHA-256 and goes to the next source", async () => {
    const { transport, requests } = scripted({
      [source.mirrors![0]!]: [reply(200, other)],
      [source.mirrors![1]!]: [reply(200, bytes)],
    });
    expect(await downloadPinned("list.txt", source, { pace: fakePace().pace, transport })).toEqual(bytes);
    expect(requests).toEqual([source.mirrors![0], source.mirrors![1]]);
  });

  it("tries the URL last, and a source with no mirrors is its URL only", async () => {
    const { transport, requests } = scripted({ [source.url]: [reply(200, bytes)] });
    expect(await downloadPinned("list.txt", { url: source.url, sha256: source.sha256 }, { pace: fakePace().pace, transport })).toEqual(bytes);
    expect(requests).toEqual([source.url]);
  });

  it("throws NoRead with each try when no source gives the bytes", async () => {
    const { transport } = scripted({
      [source.mirrors![0]!]: [reply(404)],
      [source.mirrors![1]!]: [reply(200, other)],
      [source.url]: [reply(503)],
    });
    const error = await downloadPinned("list.txt", source, { pace: fakePace().pace, transport }).then(
      () => undefined,
      (thrown: unknown) => thrown,
    );
    expect(isNoRead(error)).toBe(true);
    const noRead = error as NoRead;
    expect(noRead.file).toBe("list.txt");
    expect(noRead.tries.map((one) => one.url)).toEqual([source.mirrors![0], source.mirrors![1], source.url, source.url, source.url]);
    expect(noRead.tries[1]!.result).toContain(sha256Of(other));
    expect(noRead.message).toMatch(/^no read: /u);
  });
});

describe("pinnedBytes", () => {
  const folders: string[] = [];
  const folder = (): string => {
    const made = mkdtempSync(join(tmpdir(), "pinned-"));
    folders.push(made);
    return made;
  };
  afterEach(() => {
    for (const made of folders.splice(0)) rmSync(made, { recursive: true, force: true });
  });

  it("reads a file with the correct SHA-256 from the folder and sends no request", async () => {
    const place = folder();
    writeFileSync(join(place, "list.txt"), bytes);
    const { transport, requests } = scripted({});
    expect(new Uint8Array(await pinnedBytes(place, "list.txt", source, { pace: fakePace().pace, transport }))).toEqual(bytes);
    expect(requests).toEqual([]);
  });

  it("downloads again when the file in the folder has other bytes, and writes the pinned bytes", async () => {
    const place = folder();
    writeFileSync(join(place, "list.txt"), other);
    const { transport, requests } = scripted({ [source.mirrors![0]!]: [reply(200, bytes)] });
    await pinnedBytes(place, "list.txt", source, { pace: fakePace().pace, transport });
    expect(requests).toEqual([source.mirrors![0]]);
    expect(sha256Of(readFileSync(join(place, "list.txt")))).toBe(source.sha256);
  });
});
