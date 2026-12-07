import {spawnSync} from "child_process";
import {cpSync, existsSync, mkdirSync, mkdtempSync, rmSync} from "fs";
import {basename, join, resolve} from "path";
import {claimLiveWorldRecord, defaultLiveWorldStateFolder, isProcessAlive, liveWorldFiles, readLiveWorldRecord} from "../../src/toolchain/liveWorld/liveWorldState";

const ROOT = resolve(__dirname, "..", "..");
const CLI = join(ROOT, "src", "toolchain", "cli.ts");
const DEMO_2D = join(ROOT, "demo", "2d");
const FIXTURE_PARENT = join(ROOT, "dist");
const FIXTURE_PREFIX = "liveWorld-";
const LEFT_OUT_OF_THE_COPY: ReadonlySet<string> = new Set([".jsengine", "generated", "node_modules"]);
const DIST_FLAG = "--dist";
const COMMAND_TIMEOUT_MS = 180_000;
const EXIT_TIMEOUT_MS = 15_000;
const POLL_INTERVAL_MS = 100;
const FIXTURE_REMOVAL_RETRIES = 5;
const EXIT_SUCCESS = 0;
const EXIT_FAILURE = 1;
const PLAYER_NAME = "cross1";
const CAMERA_NAME = "cameraEntity";
const EDITED_XYZ = [2, 1, 0];
const PAUSED_XYZ = [5, 5, 0];
const STEPS = 3;
const MORE_STEPS = 2;
const UNUSED_PID = 2 ** 30;

interface CommandRun {
    readonly status: number | null;
    readonly stdout: string;
    readonly stderr: string;
}

interface EntityNode {
    readonly id: number;
    readonly name: string | null;
    readonly children: readonly EntityNode[];
}

function log(message: string): void {
    process.stdout.write(message + "\n");
}

let failures = 0;
function expect(condition: boolean, label: string): void {
    if (condition) log(`ok   ${label}`);
    else {
        failures++;
        log(`FAIL ${label}`);
    }
}

const sleep = (ms: number) => new Promise(done => setTimeout(done, ms));

function sameJson(a: unknown, b: unknown): boolean {
    return JSON.stringify(a) === JSON.stringify(b);
}

function world(project: string, args: readonly string[]): CommandRun {
    const run = spawnSync(process.execPath, [CLI, "world", ...args, "--project", project], {cwd: ROOT, encoding: "utf8", timeout: COMMAND_TIMEOUT_MS});
    return {status: run.status, stdout: run.stdout ?? "", stderr: run.stderr ?? ""};
}

function worldJson(project: string, args: readonly string[]): unknown {
    const run = world(project, [...args, "--json"]);
    if (run.status !== EXIT_SUCCESS) throw new Error(`jsengine world ${args.join(" ")} exited with ${run.status}: ${run.stderr.trim()}`);
    return JSON.parse(run.stdout);
}

function shown(run: CommandRun): string {
    return `exit ${run.status}: ${(run.stdout + run.stderr).trim()}`;
}

function fieldValue(project: string, entity: string, field: string): unknown {
    return (worldJson(project, ["get", entity, field]) as {value: unknown}).value;
}

function findNamed(nodes: readonly EntityNode[], name: string, parent: EntityNode | undefined = undefined): {node: EntityNode, parent: EntityNode | undefined} | undefined {
    for (const node of nodes) {
        if (node.name === name) return {node, parent};
        const found = findNamed(node.children, name, node);
        if (found !== undefined) return found;
    }
    return undefined;
}

async function processEnded(pid: number): Promise<boolean> {
    const deadline = performance.now() + EXIT_TIMEOUT_MS;
    while (isProcessAlive(pid)) {
        if (performance.now() > deadline) return false;
        await sleep(POLL_INTERVAL_MS);
    }
    return true;
}

function copyOfDemo2d(): string {
    mkdirSync(FIXTURE_PARENT, {recursive: true});
    const folder = mkdtempSync(join(FIXTURE_PARENT, FIXTURE_PREFIX));
    cpSync(DEMO_2D, folder, {recursive: true, filter: source => !LEFT_OUT_OF_THE_COPY.has(basename(source))});
    return folder;
}

async function verifyLiveWorld(project: string, statePath: string): Promise<number | undefined> {
    const started = world(project, ["start"]);
    expect(started.status === EXIT_SUCCESS && started.stdout.includes("started the world"), `start builds the project and runs its world in the background (${shown(started)})`);
    const record = readLiveWorldRecord(statePath);
    expect(record?.status === "running" && record.pid !== process.pid && isProcessAlive(record.pid), `the state file names the running world process (${JSON.stringify(record?.pid)})`);
    if (record === undefined) return undefined;

    const again = world(project, ["start"]);
    expect(again.status === EXIT_SUCCESS && again.stdout.includes(`already runs`) && again.stdout.includes(`process ${record.pid}`), `a second start reports the running world (${shown(again)})`);

    const tree = worldJson(project, ["entities"]) as {entities: EntityNode[]};
    const player = findNamed(tree.entities, PLAYER_NAME);
    expect(player !== undefined && player.parent?.name === CAMERA_NAME, `entities lists ${PLAYER_NAME} under ${CAMERA_NAME}`);

    const set = world(project, ["set", PLAYER_NAME, "LocalPosition.xyz", JSON.stringify(EDITED_XYZ)]);
    expect(set.status === EXIT_SUCCESS && set.stdout.includes("(was [0,0,0])"), `set changes a field and says what it was (${shown(set)})`);
    expect(sameJson(fieldValue(project, PLAYER_NAME, "LocalPosition.xyz"), EDITED_XYZ), `get reads the field back from the world`);
    const byId = player === undefined ? undefined : fieldValue(project, String(player.node.id), "LocalPosition.xyz.0");
    expect(byId === EDITED_XYZ[0], `get addresses the entity by runtime id and a part of a field (${JSON.stringify(byId)})`);

    const stepped = worldJson(project, ["step", String(STEPS)]) as {mode: string, gameplayTicks: number};
    expect(stepped.mode === "paused" && stepped.gameplayTicks === STEPS, `step ${STEPS} runs that many gameplay ticks and stays paused (${JSON.stringify(stepped)})`);
    const more = worldJson(project, ["step", String(MORE_STEPS)]) as {gameplayTicks: number};
    expect(more.gameplayTicks === STEPS + MORE_STEPS, `stepping again counts on (${more.gameplayTicks})`);
    world(project, ["set", PLAYER_NAME, "LocalPosition.xyz", JSON.stringify(PAUSED_XYZ)]);
    const edit = world(project, ["edit"]);
    expect(edit.status === EXIT_SUCCESS && edit.stdout.trim() === "editing", `edit stops play (${shown(edit)})`);
    expect(sameJson(fieldValue(project, PLAYER_NAME, "LocalPosition.xyz"), EDITED_XYZ), `edit restores the scene as it was before stepping, keeping the edit made while editing`);

    const status = worldJson(project, ["status"]) as {mode: string, gameplayTicks: number, entityCount: number, pid: number};
    expect(status.mode === "edit" && status.gameplayTicks === 0 && status.entityCount > 0 && status.pid === record.pid, `status reports the mode, ticks and entities (${JSON.stringify(status)})`);

    const unknown = world(project, ["get", "crosss1"]);
    expect(unknown.status !== EXIT_SUCCESS && unknown.stderr.includes(`did you mean ${PLAYER_NAME}`), `an unknown entity name suggests close ones (${shown(unknown)})`);

    const stopped = world(project, ["stop"]);
    expect(stopped.status === EXIT_SUCCESS, `stop ends the world (${shown(stopped)})`);
    expect(await processEnded(record.pid), `the world process ${record.pid} has ended`);
    expect(!existsSync(statePath), `the state file is gone`);
    const after = world(project, ["status"]);
    expect(after.status === EXIT_FAILURE && after.stderr.includes("no world runs"), `status after stop says no world runs (${shown(after)})`);
    return record.pid;
}

function verifyStaleState(project: string, statePath: string): void {
    claimLiveWorldRecord(statePath, {status: "starting", startId: "stale", pid: UNUSED_PID, projectFolder: project, backend: "cells", scenePathOrNull: null});
    const stale = world(project, ["entities"]);
    expect(stale.status === EXIT_FAILURE && stale.stderr.includes("is no longer running") && !existsSync(statePath),
        `a state file whose process ended is reported and removed (${shown(stale)})`);
}

async function main(): Promise<void> {
    if (process.versions.bun === undefined) {
        log("live world check: skipped, jsengine world runs under bun");
        return;
    }
    if (process.argv.includes(DIST_FLAG)) {
        log("live world check: skipped, the world is built from the project sources, not a built site");
        return;
    }
    const project = copyOfDemo2d();
    const statePath = liveWorldFiles(project, defaultLiveWorldStateFolder()).statePath;
    let hostPid: number | undefined;
    try {
        hostPid = await verifyLiveWorld(project, statePath);
        verifyStaleState(project, statePath);
    } catch (error) {
        expect(false, `live world: ${error instanceof Error ? error.message : String(error)}`);
    } finally {
        const leftover = readLiveWorldRecord(statePath)?.pid ?? hostPid;
        if (leftover !== undefined && leftover !== UNUSED_PID && isProcessAlive(leftover)) {
            world(project, ["stop"]);
            if (!await processEnded(leftover)) process.kill(leftover);
            expect(false, `the world process ${leftover} was still running after the checks`);
        }
        rmSync(statePath, {force: true});
        rmSync(liveWorldFiles(project, defaultLiveWorldStateFolder()).logPath, {force: true});
        rmSync(project, {recursive: true, force: true, maxRetries: FIXTURE_REMOVAL_RETRIES});
    }
    if (failures > 0) {
        console.error(`${failures} live world failures`);
        process.exit(1);
    }
    log("live world OK");
    process.exit(0);
}

void main();
