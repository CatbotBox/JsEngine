import type {Platform} from "../../engine/platform/platform";
import {timerFrameScheduler} from "../../engine/platform/timerFrameScheduler";
import {QuitHolds} from "../../engine/platform/quitHolds";
import {createNodeFiles} from "./nodeFiles";
import {createNodeWorkers} from "./nodeWorkers";

interface NodeProcess {
    readonly env: Readonly<Record<string, string | undefined>>;
    once(event: "exit" | "SIGTERM", listener: () => void): void;
    removeListener(event: "exit" | "SIGTERM", listener: () => void): void;
    exit(code: number): void;
}

const SUCCESS_EXIT_CODE = 0;

interface NodeZlib {
    inflateSync(bytes: Uint8Array): Uint8Array;
    deflateSync(bytes: Uint8Array): Uint8Array;
}

interface NodeOs {
    availableParallelism?(): number;
    cpus(): readonly unknown[];
}

function nodeProcess(): NodeProcess {
    return process as unknown as NodeProcess;
}

let sharedPlatform: Platform | undefined;

export function nodePlatform(): Platform {
    return sharedPlatform ??= createNodePlatform();
}

function createNodePlatform(): Platform {
    const now = (): number => performance.now();
    const quitHolds = new QuitHolds();
    return {
        files: createNodeFiles(),
        inflate: nodeInflate,
        workers: createNodeWorkers(),
        hardwareConcurrency,
        requestedRasterWorkers,
        now,
        onExit,
        quit: () => quitHolds.quitAfterSettling(quitProcess),
        holdQuitUntil: settled => quitHolds.hold(settled),
        frameScheduler: timerFrameScheduler(now),
    };
}

function nodeInflate(bytes: Uint8Array): Uint8Array {
    const inflated = (require("zlib") as NodeZlib).inflateSync(bytes);
    return new Uint8Array(inflated.buffer, inflated.byteOffset, inflated.byteLength);
}

export function nodeDeflate(bytes: Uint8Array): Uint8Array {
    return new Uint8Array((require("zlib") as NodeZlib).deflateSync(bytes));
}

function hardwareConcurrency(): number {
    try {
        const os = require("os") as NodeOs;
        return os.availableParallelism?.() ?? os.cpus().length;
    } catch {
        return 1;
    }
}

function requestedRasterWorkers(): number | undefined {
    const requested = nodeProcess().env.JSENGINE_RASTER_THREADS;
    if (requested === undefined) return undefined;
    const parsed = Number.parseInt(requested, 10);
    return Number.isFinite(parsed) ? parsed : undefined;
}

function onExit(callback: () => void): () => void {
    const host = nodeProcess();
    host.once("exit", callback);
    host.once("SIGTERM", callback);
    return () => {
        host.removeListener("exit", callback);
        host.removeListener("SIGTERM", callback);
    };
}

function quitProcess(): void {
    nodeProcess().exit(SUCCESS_EXIT_CODE);
}
