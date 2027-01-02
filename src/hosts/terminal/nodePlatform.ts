import type {Platform} from "../../engine/platform/platform";
import {timerFrameScheduler} from "../../engine/platform/timerFrameScheduler";
import {QuitHolds} from "../../engine/platform/quitHolds";
import {createNodeFiles} from "./nodeFiles";
import {createNodeWorkers} from "./nodeWorkers";

interface NodeProcess {
    readonly env: Readonly<Record<string, string | undefined>>;
    readonly pid: number;
    prependListener(event: "SIGTERM", listener: () => void): void;
    once(event: "exit", listener: () => void): void;
    removeListener(event: "exit" | "SIGTERM", listener: () => void): void;
    listenerCount(event: "SIGTERM"): number;
    kill(pid: number, signal: "SIGTERM"): void;
    exit(code: number): void;
}

const SUCCESS_EXIT_CODE = 0;
const OWN_LISTENER = 1;

export const STOP_HOLD_TIMEOUT_MS = 6000;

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
    const quitHolds = new QuitHolds(), exitWatch = new ExitWatch(nodeProcess(), quitHolds);
    return {
        files: createNodeFiles(),
        inflate: nodeInflate,
        workers: createNodeWorkers(),
        hardwareConcurrency,
        requestedRasterWorkers,
        now,
        onExit: callback => exitWatch.onExit(callback),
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

class ExitWatch {
    private readonly callbacks = new Set<() => void>();
    private isStopping = false;
    private readonly exiting = (): void => this.runCallbacks();
    private readonly stopSignalled = (): void => this.stop();

    public constructor(private readonly host: NodeProcess, private readonly quitHolds: QuitHolds) {
    }

    public onExit(callback: () => void): () => void {
        const entry = (): void => callback();
        if (this.callbacks.size === 0 && !this.isStopping) this.watch();
        this.callbacks.add(entry);
        return () => {
            if (this.callbacks.delete(entry) && this.callbacks.size === 0 && !this.isStopping) this.unwatch();
        };
    }

    private watch(): void {
        this.host.once("exit", this.exiting);
        this.host.prependListener("SIGTERM", this.stopSignalled);
    }

    private unwatch(): void {
        this.host.removeListener("exit", this.exiting);
        this.host.removeListener("SIGTERM", this.stopSignalled);
    }

    private stop(): void {
        if (this.isStopping) return;
        this.isStopping = true;
        const programEndsItself = this.host.listenerCount("SIGTERM") > OWN_LISTENER, settling = this.quitHolds.settledOrUndefined(STOP_HOLD_TIMEOUT_MS);
        this.runCallbacks();
        if (programEndsItself) return;
        void (settling ?? Promise.resolve()).then(() => {
            this.host.removeListener("SIGTERM", this.stopSignalled);
            this.host.kill(this.host.pid, "SIGTERM");
        });
    }

    private runCallbacks(): void {
        const callbacks = [...this.callbacks];
        this.callbacks.clear();
        for (const callback of callbacks) callback();
    }
}

function quitProcess(): void {
    nodeProcess().exit(SUCCESS_EXIT_CODE);
}
