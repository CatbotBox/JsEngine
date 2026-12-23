import {MS_PER_SECOND} from "../math/units";

export interface SaveDataProcesses {
    ownMark(): string;

    runsElsewhere(mark: string): boolean;
}

export interface RunningProgram {
    readonly pid: number;
    kill(pid: number, signal: number): unknown;
}

export interface RunningMachine {
    uptime(): number;
}

interface ProcessMark {
    readonly pid: number;
    readonly machineStartedMs: number;
}

export const SAME_MACHINE_START_MS = 60_000;

const ASK_WITHOUT_STOPPING = 0;
const NOT_PERMITTED = "EPERM";

function processMarkOf(text: string): ProcessMark | undefined {
    try {
        const {pid, machineStartedMs} = JSON.parse(text) as Partial<ProcessMark>;
        return typeof pid === "number" && typeof machineStartedMs === "number" ? {pid, machineStartedMs} : undefined;
    } catch {
        return undefined;
    }
}

export function saveDataProcessesOf(program: RunningProgram, machine: RunningMachine, now: () => number = Date.now): SaveDataProcesses {
    const machineStartedMs = (): number => now() - machine.uptime() * MS_PER_SECOND;
    const isRunning = (pid: number): boolean => {
        try {
            program.kill(pid, ASK_WITHOUT_STOPPING);
            return true;
        } catch (error) {
            return (error as {readonly code?: unknown}).code === NOT_PERMITTED;
        }
    };
    return {
        ownMark: () => JSON.stringify({pid: program.pid, machineStartedMs: machineStartedMs()} satisfies ProcessMark),
        runsElsewhere: text => {
            const mark = processMarkOf(text);
            return mark !== undefined && mark.pid !== program.pid && Math.abs(mark.machineStartedMs - machineStartedMs()) < SAME_MACHINE_START_MS && isRunning(mark.pid);
        },
    };
}
