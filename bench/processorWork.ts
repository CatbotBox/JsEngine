const MACOS = "darwin";
const RESOURCE_USAGE_VERSION = 4;
const RESOURCE_USAGE_WORDS = 64;
const INSTRUCTIONS_WORD = 31;
const CYCLES_WORD = 32;
const MICROSECONDS_PER_MS = 1000;
const MILLION = 1e6;

export interface ProcessWork {
    readonly megacycles: number;
    readonly megainstructions: number;
}

export interface ProcessorWork extends ProcessWork {
    readonly threadMs: number;
}

type CounterReader = (pid: number, words: BigUint64Array) => void;

function nothingCounted(): void {
}

function counterReader(): CounterReader {
    if (process.platform !== MACOS || process.versions.bun === undefined) return nothingCounted;
    const {dlopen, FFIType, ptr} = require("bun:ffi") as typeof import("bun:ffi");
    const {symbols} = dlopen("libSystem.B.dylib", {proc_pid_rusage: {args: [FFIType.i32, FFIType.i32, FFIType.ptr], returns: FFIType.i32}});
    return (pid, words) => {
        symbols.proc_pid_rusage(pid, RESOURCE_USAGE_VERSION, ptr(words));
    };
}

const words = new BigUint64Array(RESOURCE_USAGE_WORDS);
const readCounters = counterReader();

export function processWork(pid: number): ProcessWork {
    readCounters(pid, words);
    return {megacycles: Number(words[CYCLES_WORD]) / MILLION, megainstructions: Number(words[INSTRUCTIONS_WORD]) / MILLION};
}

export function processorWork(): ProcessorWork {
    const work = processWork(process.pid), {user, system} = process.threadCpuUsage();
    return {...work, threadMs: (user + system) / MICROSECONDS_PER_MS};
}
