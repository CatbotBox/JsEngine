import {spawn} from "child_process";
import type {ChildProcess} from "child_process";
import {randomBytes} from "crypto";
import {closeSync, openSync, readFileSync, rmSync} from "fs";
import {CliError} from "../cliArguments";
import {REPO_ROOT} from "../repoPaths";
import {PRIVATE_FILE_MODE} from "../userStateFolder";
import type {LiveWorldConnection, LiveWorldProject} from "./liveWorldConnection";
import {LIVE_WORLD_HOST_MAIN, liveWorldHostArguments} from "./liveWorldHostArguments";
import {claimLiveWorldRecord, isProcessAlive, lookUpLiveWorld, readLiveWorldRecord, removeLiveWorldRecord, replaceLiveWorldRecord} from "./liveWorldState";
import type {LiveWorldBackend, LiveWorldRecord, RunningLiveWorld, StartingLiveWorld} from "./liveWorldState";
import {errorText} from "../../engine/debugging/errorText";

export interface LiveWorldStartRequest {
    readonly project: LiveWorldProject;
    readonly backend: LiveWorldBackend;
    readonly scenePathOrNull: string | null;
}

export type LiveWorldStart =
    | {readonly kind: "started"; readonly record: RunningLiveWorld; readonly staleOrNone: LiveWorldRecord | undefined}
    | {readonly kind: "alreadyThere"; readonly record: LiveWorldRecord};

interface HostProcess {
    ended: boolean;
}

const START_ID_BYTES = 8;
const HOST_EXIT_GRACE_MS = 2_000;
const CLAIM_ATTEMPTS = 2;
const START_TIMEOUT_MS = 180_000;
const STOP_TIMEOUT_MS = 15_000;
const KILL_TIMEOUT_MS = 5_000;
const POLL_INTERVAL_MS = 100;
const MS_PER_SECOND = 1000;
const LOG_TAIL_LINES = 20;
const LOG_TIME = /^\d{4}-\d\d-\d\dT[\d:.]+Z (error: )?/;
const LOG_PROGRESS = /^(info: |stopped$)/;
const TRUNCATE = "w";
const LINE_BREAK = /\r?\n/;
const UTF8 = "utf8";
const IGNORED_INPUT = "ignore";

const sleep = (ms: number) => new Promise(done => setTimeout(done, ms));

export function logTail(logPath: string): string[] {
    try {
        const lines = readFileSync(logPath, UTF8).split(LINE_BREAK).filter(line => line.trim().length > 0).map(line => line.replace(LOG_TIME, ""));
        const telling = lines.filter(line => !LOG_PROGRESS.test(line));
        return (telling.length === 0 ? lines : telling).slice(-LOG_TAIL_LINES);
    } catch {
        return [];
    }
}

function spawnHost(request: LiveWorldStartRequest, startId: string): ChildProcess {
    const {project, backend, scenePathOrNull} = request;
    const log = openSync(project.files.logPath, TRUNCATE, PRIVATE_FILE_MODE);
    try {
        const args = liveWorldHostArguments({projectFolder: project.folder, backend, scenePathOrNull, statePath: project.files.statePath, startId});
        return spawn(process.execPath, [LIVE_WORLD_HOST_MAIN, ...args], {cwd: REPO_ROOT, detached: true, stdio: [IGNORED_INPUT, log, log], windowsHide: true});
    } finally {
        closeSync(log);
    }
}

async function recordHostPid(statePath: string, starting: StartingLiveWorld, pid: number): Promise<void> {
    const current = readLiveWorldRecord(statePath);
    if (current?.status === "starting" && current.startId === starting.startId) await replaceLiveWorldRecord(statePath, {...starting, pid});
}

async function endWithin(host: HostProcess, timeoutMs: number): Promise<void> {
    const deadline = performance.now() + timeoutMs;
    while (!host.ended && performance.now() < deadline) await sleep(POLL_INTERVAL_MS);
}

async function launchHost(request: LiveWorldStartRequest, starting: StartingLiveWorld, staleOrNone: LiveWorldRecord | undefined): Promise<LiveWorldStart> {
    const {project} = request;
    const {statePath, logPath} = project.files;
    let child: ChildProcess;
    try {
        child = spawnHost(request, starting.startId);
    } catch (error) {
        removeLiveWorldRecord(statePath, starting.startId);
        throw new CliError(`could not start bun for the world of ${project.label}: ${errorText(error)}`);
    }
    const host: HostProcess = {ended: false};
    child.once("exit", () => host.ended = true);
    child.once("error", () => host.ended = true);
    child.unref();
    if (child.pid !== undefined) await recordHostPid(statePath, starting, child.pid);
    const deadline = performance.now() + START_TIMEOUT_MS;
    for (;;) {
        const record = readLiveWorldRecord(statePath);
        const ours = record !== undefined && record.startId === starting.startId;
        if (ours && record.status === "running") return {kind: "started", record, staleOrNone};
        if (!ours) await endWithin(host, HOST_EXIT_GRACE_MS);
        if (host.ended) {
            removeLiveWorldRecord(statePath, starting.startId);
            throw new CliError(`the world for ${project.label} did not start:`, logTail(logPath));
        }
        if (!ours) throw new CliError(`another jsengine world command replaced this start of the world for ${project.label}; it stops on its own`);
        if (performance.now() > deadline) {
            child.kill();
            removeLiveWorldRecord(statePath, starting.startId);
            throw new CliError(`the world for ${project.label} did not start within ${START_TIMEOUT_MS / MS_PER_SECOND} s; its log ends with:`, logTail(logPath));
        }
        await sleep(POLL_INTERVAL_MS);
    }
}

export async function startLiveWorld(request: LiveWorldStartRequest): Promise<LiveWorldStart> {
    const {project, backend, scenePathOrNull} = request;
    const statePath = project.files.statePath;
    const startId = randomBytes(START_ID_BYTES).toString("hex");
    const starting: StartingLiveWorld = {status: "starting", startId, pid: process.pid, projectFolder: project.folder, backend, scenePathOrNull};
    let staleOrNone: LiveWorldRecord | undefined;
    for (let attempt = 0; attempt < CLAIM_ATTEMPTS; attempt++) {
        const found = lookUpLiveWorld(statePath);
        if (found.kind === "live") return {kind: "alreadyThere", record: found.record};
        if (found.kind === "stale") staleOrNone = found.record;
        if (claimLiveWorldRecord(statePath, starting)) return await launchHost(request, starting, staleOrNone);
    }
    throw new CliError(`could not claim ${statePath} for the world of ${project.label}; another jsengine world start may be running`);
}

async function processEnded(pid: number, timeoutMs: number): Promise<boolean> {
    const deadline = performance.now() + timeoutMs;
    while (isProcessAlive(pid)) {
        if (performance.now() > deadline) return false;
        await sleep(POLL_INTERVAL_MS);
    }
    return true;
}

export async function stopLiveWorld(connection: LiveWorldConnection): Promise<void> {
    const {project, record} = connection;
    await connection.call({kind: "stop"});
    if (!await processEnded(record.pid, STOP_TIMEOUT_MS)) {
        process.kill(record.pid);
        if (!await processEnded(record.pid, KILL_TIMEOUT_MS)) throw new CliError(`the world for ${project.label} (process ${record.pid}) did not end`);
    }
    removeLiveWorldRecord(project.files.statePath, record.startId);
    rmSync(project.files.logPath, {force: true});
}
