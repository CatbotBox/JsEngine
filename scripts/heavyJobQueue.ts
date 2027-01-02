import {spawn} from "child_process";
import type {ChildProcess} from "child_process";
import {existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync} from "fs";
import {homedir} from "os";
import {join} from "path";
import {killWithThisProcess} from "../src/toolchain/launch/killWithThisProcess";
import {isRunning, killProcessGroup} from "../tests/support/childServers";
import type {Command} from "../tests/support/childServers";

export const CHECKS_FOLDER = join(homedir(), ".cache", "jsengine-checks");
export const SKIP_QUEUE_VARIABLE = "JSENGINE_SKIP_QUEUE";
const TICKET_NAME = /^\d+$/;
const LONGEST_RUN_FILE = join(CHECKS_FOLDER, "longestJobMinutes");
const MS_PER_MINUTE = 60_000;
const NO_TICKET = 0;
const NEXT_TICKET = 1;
const KILL_WAIT_MS = 5000;
const FAILED_EXIT_CODE = 1;
const INTERRUPTIONS = ["SIGINT", "SIGTERM", "SIGHUP"] as const;
const EXCLUSIVE_CREATION = {flag: "wx"} as const;
const TIME_FORMAT = {hour: "2-digit", minute: "2-digit"} as const;

interface Ticket {
    readonly processId: number;
    readonly checkout: string;
    readonly command: string;
    readonly since: number;
}

export interface HeavyJobQueue {
    readonly folder: string;
    readonly pollMs: number;
    readonly unchangedPollsUntilDropped: number;
    readonly longestRunMsOrNone?: number;
}

export function positiveWholeNumberIn(file: string): number | undefined {
    try {
        const number = Number(readFileSync(file, "utf8"));
        return Number.isInteger(number) && number > 0 ? number : undefined;
    } catch {
        return undefined;
    }
}

function longestRunMsOfThisMachine(): number | undefined {
    const minutes = positiveWholeNumberIn(LONGEST_RUN_FILE);
    return minutes === undefined ? undefined : minutes * MS_PER_MINUTE;
}

const HEAVY_JOBS: HeavyJobQueue = {folder: join(CHECKS_FOLDER, "queue"), pollMs: 1000, unchangedPollsUntilDropped: 30, longestRunMsOrNone: longestRunMsOfThisMachine()};

function errorCodeOf(error: unknown): string | undefined {
    return (error as NodeJS.ErrnoException).code;
}

function ticketsIn(folder: string): number[] {
    return readdirSync(folder).filter(name => TICKET_NAME.test(name)).map(Number).sort((a, b) => a - b);
}

function writtenTicketOrNone(path: string): Ticket | undefined {
    try {
        return JSON.parse(readFileSync(path, "utf8")) as Ticket;
    } catch {
        return undefined;
    }
}

function createdExclusively(path: string, text: string): boolean {
    try {
        writeFileSync(path, text, EXCLUSIVE_CREATION);
        return true;
    } catch (error) {
        if (errorCodeOf(error) === "EEXIST") return false;
        throw error;
    }
}

function ticketText(command: Command): string {
    return JSON.stringify({processId: process.pid, checkout: process.cwd(), command: command.join(" "), since: Date.now()} satisfies Ticket);
}

function takenTicket(folder: string, command: Command): number {
    mkdirSync(folder, {recursive: true});
    for (;;) {
        const ticket = (ticketsIn(folder).at(-1) ?? NO_TICKET) + NEXT_TICKET, path = join(folder, String(ticket));
        if (!createdExclusively(path, ticketText(command))) continue;
        if (ticketsIn(folder).at(-1) === ticket) return ticket;
        rmSync(path, {force: true});
    }
}

function waitingLine({checkout, command, since}: Ticket): string {
    return `waiting for "${command}" of ${checkout}, there since ${new Date(since).toLocaleTimeString([], TIME_FORMAT)} (${SKIP_QUEUE_VARIABLE}=1 skips the wait)`;
}

async function untilFirst(ticket: number, {folder, pollMs, unchangedPollsUntilDropped}: HeavyJobQueue): Promise<void> {
    let announced = NO_TICKET, watched = NO_TICKET, touchedAt: number | undefined, unchangedPolls = 0;
    for (let first = ticketsIn(folder)[0]; first < ticket; first = ticketsIn(folder)[0]) {
        const path = join(folder, String(first)), holder = writtenTicketOrNone(path), lastTouch = statSync(path, {throwIfNoEntry: false})?.mtimeMs;
        unchangedPolls = first === watched && lastTouch === touchedAt ? unchangedPolls + 1 : 0;
        watched = first;
        touchedAt = lastTouch;
        if (unchangedPolls >= unchangedPollsUntilDropped || holder !== undefined && !isRunning(holder.processId)) {
            rmSync(path, {force: true});
            continue;
        }
        if (holder !== undefined && announced !== first) {
            console.error(waitingLine(holder));
            announced = first;
        }
        await Bun.sleep(pollMs);
    }
}

function exitCodeOf(child: ChildProcess): Promise<number> {
    return new Promise((settle, fail) => child.on("error", fail).on("close", exitCode => settle(exitCode ?? FAILED_EXIT_CODE)));
}

function run([executable, ...args]: Command): ChildProcess {
    const child = spawn(executable, args, {stdio: "inherit", env: {...process.env, [SKIP_QUEUE_VARIABLE]: "1"}});
    if (child.pid !== undefined) killWithThisProcess(child.pid, new Promise(settle => child.once("exit", settle)));
    return child;
}

function failAfter(longestRunMs: number, command: Command): void {
    setTimeout(() => {
        console.error(`ended "${command.join(" ")}", which ran longer than the ${longestRunMs / MS_PER_MINUTE} minutes that ${LONGEST_RUN_FILE} allows a job`);
        process.exit(FAILED_EXIT_CODE);
    }, longestRunMs).unref();
}

export async function runInTurn(command: Command, queue: HeavyJobQueue = HEAVY_JOBS): Promise<number> {
    if (process.env[SKIP_QUEUE_VARIABLE] !== undefined) return await exitCodeOf(run(command));
    const ticket = takenTicket(queue.folder, command), path = join(queue.folder, String(ticket));
    let child: ChildProcess | undefined, interrupted = false;
    process.on("exit", () => rmSync(path, {force: true}));
    for (const signal of INTERRUPTIONS) process.on(signal, () => {
        if (child === undefined) process.exit(FAILED_EXIT_CODE);
        interrupted = true;
        killProcessGroup(child);
        setTimeout(() => child?.kill("SIGKILL"), KILL_WAIT_MS).unref();
    });
    const touching = setInterval(() => {
        if (existsSync(path)) utimesSync(path, new Date(), new Date());
    }, queue.pollMs);
    await untilFirst(ticket, queue);
    writeFileSync(path, ticketText(command));
    child = run(command);
    if (queue.longestRunMsOrNone !== undefined) failAfter(queue.longestRunMsOrNone, command);
    const exitCode = await exitCodeOf(child);
    clearInterval(touching);
    return interrupted ? FAILED_EXIT_CODE : exitCode;
}
