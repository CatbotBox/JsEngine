import type {HostedGameServerRequest} from "../../../hosts/server";
import {killWithThisProcess} from "../../launch/killWithThisProcess";

export interface MatchChildEnd {
    readonly exitCodeOrNull: number | null;
    readonly signalOrNull: string | null;
}

export interface MatchChildListener {
    reported(report: unknown): void;
    wroteErrors(bytes: number): void;
    ended(end: MatchChildEnd): void;
}

export interface MatchChild {
    readonly lastErrors: Promise<string>;
    send(request: HostedGameServerRequest): void;
    kill(): void;
}

const ChildOutput = {
    Shown: "shown",
    Kept: "kept",
} as const;

type ChildOutput = typeof ChildOutput[keyof typeof ChildOutput];

export type StartMatchChild = (script: string, listener: MatchChildListener) => MatchChild;

export const KEPT_ERROR_BYTES = 4096;

const KILL_SIGNAL = "SIGKILL";
const BUN_FLAGS: readonly string[] = ["--no-orphans", "--no-env-file"];
const NEEDED_VARIABLES: readonly string[] = ["SystemRoot"];
const CONTROL_CHARACTERS = /[^\P{Cc}\n\t]/gu;
const NO_TEXT = "";
const NO_BYTES = Buffer.alloc(0);

function neededEnvironment(): Record<string, string> {
    return Object.fromEntries(NEEDED_VARIABLES.flatMap(name => {
        const value = process.env[name];
        return value === undefined ? [] : [[name, value]];
    }));
}

export async function lastTextOf(stream: AsyncIterable<Uint8Array>, read: (bytes: number) => void): Promise<string> {
    let kept = NO_BYTES;
    for await (const chunk of stream) {
        kept = Buffer.concat([kept, chunk.subarray(-KEPT_ERROR_BYTES)]).subarray(-KEPT_ERROR_BYTES);
        read(chunk.length);
    }
    return kept.toString().replace(CONTROL_CHARACTERS, NO_TEXT).trim();
}

export function startWorldChild(script: string, listener: MatchChildListener): MatchChild {
    return startChild(script, listener, ChildOutput.Shown);
}

export function startMatchChild(script: string, listener: MatchChildListener): MatchChild {
    return startChild(script, listener, ChildOutput.Kept);
}

function startChild(script: string, listener: MatchChildListener, output: ChildOutput): MatchChild {
    const child = Bun.spawn([process.execPath, ...BUN_FLAGS, script], {
        env: neededEnvironment(),
        stdio: output === ChildOutput.Shown ? ["ignore", "inherit", "inherit"] : ["ignore", "ignore", "pipe"],
        ipc: report => listener.reported(report),
    });
    killWithThisProcess(child.pid, child.exited);
    void child.exited.then(() => listener.ended({exitCodeOrNull: child.exitCode, signalOrNull: child.signalCode}));
    const kill = (): void => child.kill(KILL_SIGNAL);
    return {
        lastErrors: child.stderr instanceof ReadableStream ? lastTextOf(child.stderr, bytes => listener.wroteErrors(bytes)).catch(() => NO_TEXT) : Promise.resolve(NO_TEXT),
        send: request => {
            try {
                child.send(request);
            } catch {
                kill();
            }
        },
        kill,
    };
}
