/**
 * The pinned files of the gates: each file has a SHA-256, and a folder keeps it. The download is `polite-crawler/pinned`: it tries
 * the mirrors before the origin, and it repeats a request after the backoff of the host.
 */
import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { gateLine, writeGateLine, type GateLineOutputs } from "@mark1russell7/rigor-bench";
import { isNoRead, pinnedClient, pinnedFile, type NoRead, type PinnedClient, type PinnedSource } from "polite-crawler/pinned";

export { sha256Of } from "polite-crawler/pinned";

/** The time limit of one request and its body, in milliseconds. It is much less than the 10 minutes of the shortest job. */
const requestLimitMs = 60_000;

/** The options of `pinnedReader`. */
export interface ReaderOptions {
  /** The name of the gate, for the check line. */
  readonly title: string;
  /**
   * This value is `true` when the command is a gate of a change. Then a host that gives no answer ends the command with 0 and a
   * warning, because the fault is not in the change. With `false`, a no read ends the command with 1.
   */
  readonly gate: boolean;
  /** The file for the record of a no read. The upload of the job then has a file, and the file tells that there is no score. */
  readonly record?: string | undefined;
  /** The client of the downloads. The default keeps one pace for each host. */
  readonly client?: PinnedClient;
  /** This function ends the command. The default is `process.exit`. */
  readonly exit?: (code: number) => never;
  /** The outputs of the check line. The default is the standard output and the step summary. */
  readonly outputs?: GateLineOutputs;
  /** The file of the step outputs. The default is the variable `GITHUB_OUTPUT`. */
  readonly stepOutput?: string | undefined;
}

/** This function gives the bytes of a pinned file. When no source gives them, it reports the no read and ends the command. */
export type PinnedReader = (name: string, source: PinnedSource) => Promise<Buffer>;

/**
 * This function tells if a no read is a fault of the pin. The origin is the last source of a download. When the origin gives other
 * bytes, or tells that it has no such file, a new run cannot help. So a wrong pin does not pass as a host that is down.
 */
export function isPinFault(error: NoRead): boolean {
  return /^(?:the SHA-256 is |404\b|410\b)/u.test(error.tries.at(-1)?.result ?? "");
}

/**
 * This function reports a no read and gives the exit code. The check line is an error for a code of 1, and a warning for a code
 * of 0. The step output `no-read` tells the job that the folder does not have all the files.
 */
export function reportNoRead(error: NoRead, options: ReaderOptions): 0 | 1 {
  const code = options.gate && !isPinFault(error) ? 0 : 1;
  const reason = error.tries.map((one) => `${one.url}: ${one.result}`).join("; ");
  writeGateLine(gateLine([{ case: error.file, outcome: "no read" }], { title: options.title, enforced: code === 1, reason }), options.outputs);
  if (options.record !== undefined) {
    mkdirSync(dirname(options.record), { recursive: true });
    writeFileSync(options.record, `${JSON.stringify({ schema: "typeset-no-read/1", title: options.title, file: error.file, tries: error.tries }, null, 2)}\n`);
  }
  const stepOutput = "stepOutput" in options ? options.stepOutput : process.env["GITHUB_OUTPUT"];
  if (stepOutput) appendFileSync(stepOutput, "no-read=true\n");
  return code;
}

/** This function gives the reader of the pinned files of a command. The files stay in `folder`. */
export function pinnedReader(folder: string, options: ReaderOptions): PinnedReader {
  const client = options.client ?? pinnedClient({ userAgent: "typeset-conformance/0.1 (+https://github.com/metrograph-labs/typeset)", timeoutMs: requestLimitMs });
  const exit = options.exit ?? ((code: number): never => process.exit(code));
  return async (name, source) => {
    try {
      return Buffer.from(await pinnedFile(client, folder, name, source));
    } catch (error) {
      if (!isNoRead(error)) throw error;
      return exit(reportNoRead(error, options));
    }
  };
}
