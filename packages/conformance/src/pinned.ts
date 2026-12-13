/**
 * The download of a pinned file: the command keeps the file in a folder and checks its SHA-256 at each read. The SHA-256 names the
 * bytes, so each source that gives the same bytes is correct: a mirror, the origin, or the cache of the Actions.
 */
import { createHash } from "node:crypto";
import { appendFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fetchTransport, isApiError, send, statusLine, type Pace, type Reply, type Transport } from "polite-crawler/api";
import { HostScheduler, realClock } from "polite-crawler/politeness";

/** This function gives the SHA-256 of bytes in hexadecimal. */
export function sha256Of(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

/** The sources of a pinned file: its URL, the URLs of mirrors with the same bytes, and the SHA-256 of the bytes. */
export interface PinnedSource {
  readonly url: string;
  readonly sha256: string;
  /** These URLs give the same bytes as `url`. The download tries them first, so the origin gets fewer requests. */
  readonly mirrors?: readonly string[] | undefined;
}

/** One try of a download: the URL and what it gave. */
export interface PinnedTry {
  readonly url: string;
  readonly result: string;
}

/**
 * No source gave the pinned bytes of a file. A gate shows it as no read: it is not a result of the change that the gate examines,
 * and it is not a pass.
 */
export class NoRead extends Error {
  readonly file: string;
  readonly tries: readonly PinnedTry[];

  constructor(file: string, tries: readonly PinnedTry[]) {
    super(`no read: no source gave the pinned bytes of ${file}. ${tries.map((one) => `${one.url}: ${one.result}`).join("; ")}`);
    this.name = "NoRead";
    this.file = file;
    this.tries = tries;
  }
}

/** This function tells if a value is a `NoRead`. */
export const isNoRead = (value: unknown): value is NoRead => value instanceof NoRead;

/** These options change a download. The defaults are a polite pace for each host and a transport over `fetch`. */
export interface DownloadOptions {
  /** This pace keeps one request at a time for each host, with the backoff of polite-crawler. */
  readonly pace?: Pace | undefined;
  readonly transport?: Transport | undefined;
  /** This value is the number of requests to one URL before the next source. The default is 3. */
  readonly tries?: number | undefined;
  /** This value is the number of redirects that one source can give. The default is 5. */
  readonly redirects?: number | undefined;
}

/** The User-Agent names the client and its repository, as polite-crawler asks. */
const USER_AGENT = "typeset-conformance/1.0 (+https://github.com/mark1russell7/typeset)";

/** The time limit of one request and its body. The largest pinned file is about 29 MB. */
const TIMEOUT_MS = 300_000;

let shared: { readonly pace: Pace; readonly transport: Transport } | undefined;

/** The pace and the transport of the process. One pace for all the downloads keeps one pace for each host. */
function defaults(): { readonly pace: Pace; readonly transport: Transport } {
  shared ??= {
    pace: { scheduler: new HostScheduler(realClock, 2, { leaseMs: TIMEOUT_MS + 60_000 }), now: realClock.now },
    transport: fetchTransport({ userAgent: USER_AGENT, timeoutMs: TIMEOUT_MS }),
  };
  return shared;
}

/** A status that can change on the next request: a time-out, a request to wait, or an error of the server. */
const retryable = (status: number): boolean => status === 408 || status === 425 || status === 429 || status >= 500;

/** This function gives the URL of a redirect, or undefined when the redirect has no URL or goes to a scheme that is not HTTP. */
function redirectOf(url: string, status: number, headers: Readonly<Record<string, string>>): string | undefined {
  const location = headers["location"];
  if (status < 300 || status >= 400 || location === undefined) return undefined;
  const next = new URL(location, url);
  return next.protocol === "https:" || next.protocol === "http:" ? next.href : undefined;
}

/**
 * This function downloads the bytes of a pinned file. It tries each mirror, then the URL. A request to wait, an error of the server
 * and a request with no answer get more tries, after the backoff of the host. Bytes with a different SHA-256 go to the next source.
 *
 * @throws NoRead when no source gave the bytes.
 */
export async function downloadPinned(name: string, source: PinnedSource, options: DownloadOptions = {}): Promise<Uint8Array> {
  const pace = options.pace ?? defaults().pace;
  const transport = options.transport ?? defaults().transport;
  const limit = options.tries ?? 3;
  const tries: PinnedTry[] = [];
  for (const start of [...(source.mirrors ?? []), source.url]) {
    let url = start;
    let redirects = 0;
    for (let attempt = 1; attempt <= limit; attempt += 1) {
      const host = new URL(url).host;
      let reply: Reply;
      try {
        ({ reply } = await send(pace, transport, {
          source: name,
          host,
          what: `the file ${name}`,
          exchange: { method: "GET", url, headers: {}, body: null, read: "bytes" },
        }));
      } catch (error) {
        if (!isApiError(error)) throw error;
        tries.push({ url, result: error.message });
        continue;
      }
      const next = redirectOf(url, reply.status, reply.headers);
      if (next !== undefined && redirects < (options.redirects ?? 5)) {
        tries.push({ url, result: `${statusLine(reply)} to ${next}` });
        url = next;
        redirects += 1;
        attempt -= 1;
        continue;
      }
      if (reply.status >= 200 && reply.status < 300) {
        const bytes = reply.bytes ?? new Uint8Array();
        const sha = sha256Of(bytes);
        if (sha === source.sha256) return bytes;
        tries.push({ url, result: `the SHA-256 is ${sha}, not ${source.sha256}` });
        break;
      }
      tries.push({ url, result: statusLine(reply) });
      if (!retryable(reply.status)) break;
    }
  }
  throw new NoRead(name, tries);
}

/**
 * This function gives the bytes of a pinned file in `folder`. It downloads the file when the folder does not have the correct bytes.
 *
 * @throws NoRead when no source gave the bytes.
 */
export async function pinnedBytes(folder: string, name: string, source: PinnedSource, options?: DownloadOptions): Promise<Buffer> {
  const path = join(folder, name);
  if (existsSync(path) && sha256Of(readFileSync(path)) === source.sha256) return readFileSync(path);
  writeFileSync(path, await downloadPinned(name, source, options));
  return readFileSync(path);
}

/** This function escapes the text of a workflow command of GitHub Actions. */
const escapeCommand = (text: string): string => text.replaceAll("%", "%25").replaceAll("\r", "%0D").replaceAll("\n", "%0A");

/**
 * This function gives the bytes of a pinned file for a command. When no source gives them, the command ends with the code 3 and the
 * annotation No read on its check, so the job shows no read, not a result of the change. The job does not pass: a required check
 * with no read cannot pass.
 */
export async function pinnedOrExit(folder: string, name: string, source: PinnedSource, options?: DownloadOptions): Promise<Buffer> {
  try {
    return await pinnedBytes(folder, name, source, options);
  } catch (error) {
    if (!isNoRead(error)) throw error;
    if (process.env["GITHUB_ACTIONS"] === "true") {
      console.log(`::error title=No read::${escapeCommand(error.message)}`);
      const summary = process.env["GITHUB_STEP_SUMMARY"];
      if (summary !== undefined) appendFileSync(summary, `### No read\n\n${error.message}\n\nThis is not a result of the change. Run the job again when a source is back.\n`);
    } else console.error(error.message);
    process.exit(3);
  }
}
