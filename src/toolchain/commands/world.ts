import {basename} from "path";
import {MAX_STEPS_PER_REQUEST, MIN_STEPS_PER_REQUEST} from "../../editor/editorProtocol";
import type {EditorMode, EditorServiceState} from "../../editor/editorProtocol";
import {SCENE_FILE_SUFFIX} from "../../engine/project/projectManifest";
import {CliError, EXIT_SUCCESS, parseArguments, usageError} from "../cliArguments";
import type {ParsedOptions} from "../cliArguments";
import {connectLiveWorld} from "../liveWorld/liveWorldConnection";
import type {LiveWorldConnection, LiveWorldProject} from "../liveWorld/liveWorldConnection";
import {inspectLiveField, liveComponentPathOf, setLiveField} from "../liveWorld/liveWorldFields";
import type {LiveComponentPath} from "../liveWorld/liveWorldFields";
import {liveEntityInspection, liveEntityNamed, liveEntityTree, modeText} from "../liveWorld/liveWorldInspection";
import {startLiveWorld, stopLiveWorld} from "../liveWorld/liveWorldLaunch";
import type {LiveWorldStart} from "../liveWorld/liveWorldLaunch";
import {LIVE_WORLD_HOSTNAME} from "../liveWorld/liveWorldProtocol";
import {DEFAULT_LIVE_WORLD_BACKEND, defaultLiveWorldStateFolder, LIVE_WORLD_BACKENDS, liveWorldFiles} from "../liveWorld/liveWorldState";
import type {LiveWorldBackend, LiveWorldRecord} from "../liveWorld/liveWorldState";
import {displayPath, projectFolderOf} from "../project";
import {projectFileOf} from "../projectData/projectFiles";
import {editorSchemaRegistry} from "../projectData/projectRegistry";
import type {FieldSelection} from "../projectData/sceneInspection";
import {jsonText, textTreeLines} from "../projectData/textTree";
import type {Inspection} from "../projectData/textTree";
import {PROJECT_OPTION} from "../targets";
import {requireScope} from "./command";
import type {CommandResult} from "./command";

type WorldOp = "start" | "status" | "stop" | "entities" | "get" | "set" | "step" | "play" | "pause" | "edit";
type ModeOp = "play" | "pause" | "edit";

interface ArgumentRange {
    readonly min: number;
    readonly max: number;
    readonly usage: string;
}

interface WorldRequest {
    readonly op: WorldOp;
    readonly positionals: readonly string[];
    readonly options: ParsedOptions;
    readonly project: LiveWorldProject;
}

export const WORLD_OPS: readonly WorldOp[] = ["start", "status", "stop", "entities", "get", "set", "step", "play", "pause", "edit"];

const OPTIONS = {
    project: PROJECT_OPTION,
    backend: {kind: "value", values: LIVE_WORLD_BACKENDS},
    scene: {kind: "value"},
    json: {kind: "flag"},
    all: {kind: "flag"},
} as const;

const NO_ARGUMENTS = 0;
const ENTITY_ONLY = 1;
const ENTITY_AND_FIELD = 2;
const ENTITY_FIELD_AND_VALUE = 3;
const OPTIONAL_COUNT = 1;
const COUNT_POSITION = 0;
const FIELD_POSITION = 1;
const NONE: ArgumentRange = {min: NO_ARGUMENTS, max: NO_ARGUMENTS, usage: ""};
const ARGUMENTS: Readonly<Record<WorldOp, ArgumentRange>> = {
    start: {...NONE, usage: "[--backend cells|pixels] [--scene <file>]"},
    status: NONE,
    stop: NONE,
    entities: NONE,
    get: {min: ENTITY_ONLY, max: ENTITY_AND_FIELD, usage: "<entity> [Type[.key[.path]]] [--all]"},
    set: {min: ENTITY_FIELD_AND_VALUE, max: ENTITY_FIELD_AND_VALUE, usage: "<entity> <Type.key[.path]> <value>"},
    step: {min: NO_ARGUMENTS, max: OPTIONAL_COUNT, usage: "[count]"},
    play: NONE,
    pause: NONE,
    edit: NONE,
};
const MODE_OF_OP: Readonly<Record<ModeOp, EditorMode>> = {play: "play", pause: "paused", edit: "edit"};
const OPTION_PREFIX = "--";
const LINE_END = "\n";
const WHOLE_NUMBER = /^\d+$/;
const WHITESPACE = /\s/;
const CURRENT_FOLDER = ".";
const ONE_STEP = 1;

function isWorldOp(value: string): value is WorldOp {
    return WORLD_OPS.some(op => op === value);
}

function shellWord(text: string): string {
    return WHITESPACE.test(text) ? `"${text}"` : text;
}

function liveWorldProjectOf(options: ParsedOptions): LiveWorldProject {
    const folder = projectFolderOf(options.value("project"));
    const shown = displayPath(folder);
    const label = shown === CURRENT_FOLDER ? basename(folder) : shown;
    const commandSuffix = options.has("project") ? ` --project ${shellWord(shown)}` : "";
    return {folder, label, commandSuffix, files: liveWorldFiles(folder, defaultLiveWorldStateFolder())};
}

function requireArgumentCount(op: WorldOp, positionals: readonly string[]): void {
    const {min, max, usage} = ARGUMENTS[op];
    const shownUsage = `jsengine world ${op}${usage.length === 0 ? "" : " " + usage}`;
    if (positionals.length < min) throw usageError(`${shownUsage}: missing ${min - positionals.length} argument(s)`);
    const extra = positionals[max];
    if (extra !== undefined) throw usageError(`${shownUsage}: drop "${extra}"`);
}

export function stepCountOf(text: string | undefined): number {
    if (text === undefined) return ONE_STEP;
    const count = Number(text);
    if (!WHOLE_NUMBER.test(text) || count < MIN_STEPS_PER_REQUEST || count > MAX_STEPS_PER_REQUEST) {
        throw usageError(`the step count must be a whole number from ${MIN_STEPS_PER_REQUEST} to ${MAX_STEPS_PER_REQUEST}; got "${text}"`);
    }
    return count;
}

function print(request: WorldRequest, text: string, json: unknown): void {
    process.stdout.write((request.options.flag("json") ? jsonText(json) : text) + LINE_END);
}

function printInspection(request: WorldRequest, inspection: Inspection): void {
    print(request, textTreeLines(inspection.nodes).join(LINE_END), inspection.json);
}

function recordJson(project: LiveWorldProject, record: LiveWorldRecord): object {
    const {status, pid, backend, scenePathOrNull, projectFolder} = record;
    const reach = record.status === "running" ? {port: record.port, startedAtMs: record.startedAtMs} : {};
    return {status, pid, ...reach, backend, scene: scenePathOrNull, project: projectFolder, ...project.files};
}

function startText(request: WorldRequest, outcome: LiveWorldStart, backend: LiveWorldBackend): string {
    const {label, commandSuffix, files} = request.project;
    const record = outcome.record;
    if (outcome.kind === "alreadyThere") {
        if (record.status === "starting") return `a world is starting for ${label} (process ${record.pid})`;
        const otherBackend = record.backend === backend ? "" : `; it runs on ${record.backend}, so stop it first to start on ${backend}`;
        return `a world already runs for ${label} on ${record.backend} (process ${record.pid}, ${LIVE_WORLD_HOSTNAME} port ${record.port}); jsengine world stop${commandSuffix} ends it${otherBackend}`;
    }
    const stale = outcome.staleOrNone === undefined ? "" : `removed the state of an earlier world that had ended (process ${outcome.staleOrNone.pid})${LINE_END}`;
    const running = outcome.record;
    return `${stale}started the world for ${label} on ${running.backend} (process ${running.pid}, ${LIVE_WORLD_HOSTNAME} port ${running.port}), editing${LINE_END}`
        + `reach it with jsengine world entities|get|set|step|play|pause|edit|status|stop${commandSuffix}; its state is ${files.statePath}, its log ${files.logPath}`;
}

async function startWorld(request: WorldRequest): Promise<void> {
    const {project, options} = request;
    const backend = (options.value("backend") ?? DEFAULT_LIVE_WORLD_BACKEND) as LiveWorldBackend;
    const sceneOption = options.value("scene");
    const scenePathOrNull = sceneOption === undefined ? null : projectFileOf(sceneOption, project.folder, SCENE_FILE_SUFFIX).projectPath;
    const outcome = await startLiveWorld({project, backend, scenePathOrNull});
    print(request, startText(request, outcome, backend), {started: outcome.kind === "started", ...recordJson(project, outcome.record)});
}

async function showStatus(request: WorldRequest, connection: LiveWorldConnection): Promise<void> {
    const {project} = request;
    const {record} = connection;
    const status = await connection.status();
    const scene = record.scenePathOrNull === null ? "" : `, scene ${record.scenePathOrNull}`;
    const lines = [
        `${project.label}: ${modeText(status)}, ${status.entityCount} entities, on ${record.backend}${scene} (process ${record.pid}, ${LIVE_WORLD_HOSTNAME} port ${record.port}, since ${new Date(record.startedAtMs).toISOString()})`,
        ...(status.worldStoppedError === null ? [] : [`the world stopped: ${status.worldStoppedError}`]),
        ...(status.failureOrNull === null ? [] : [`the world failed: ${status.failureOrNull}`]),
        `log: ${project.files.logPath}`,
    ];
    print(request, lines.join(LINE_END), {...recordJson(project, record), ...status});
}

function selectionOf(options: ParsedOptions): FieldSelection {
    return options.flag("all") ? "allFields" : "changedFields";
}

async function getEntity(request: WorldRequest, connection: LiveWorldConnection, componentOrNone: LiveComponentPath | undefined): Promise<Inspection> {
    const [entityNameOrId] = request.positionals;
    const entity = liveEntityNamed((await connection.request({op: "listEntities"})).entities, entityNameOrId);
    const key = componentOrNone?.keyOrNone;
    if (componentOrNone !== undefined && key !== undefined) return await inspectLiveField(connection, entity, componentOrNone, key);
    const details = await connection.request({op: "getEntity", entity: entity.entity});
    return liveEntityInspection(editorSchemaRegistry(request.project.folder, "asTheyAre"), details, selectionOf(request.options), componentOrNone?.typeName);
}

async function setField(request: WorldRequest, connection: LiveWorldConnection): Promise<void> {
    const [entityNameOrId, fieldPath, valueText] = request.positionals;
    const list = await connection.request({op: "listEntities"});
    const registry = editorSchemaRegistry(request.project.folder, "asTheyAre");
    const outcome = await setLiveField(connection, {registry, projectFolder: request.project.folder, list}, entityNameOrId, fieldPath, valueText);
    print(request, outcome.summary, outcome.json);
}

function stateText(state: EditorServiceState): string {
    if (state.worldStoppedError !== null) throw new CliError(`the world stopped: ${state.worldStoppedError}`);
    return modeText(state);
}

async function step(request: WorldRequest, connection: LiveWorldConnection, count: number): Promise<void> {
    const state = await connection.request({op: "step", count});
    const text = state.mode === "edit" ? `the game quit during the steps, so play stopped and the scene was restored; ${stateText(state)}` : `stepped ${count}: ${stateText(state)}`;
    print(request, text, {stepped: count, ...state});
}

async function changeMode(request: WorldRequest, connection: LiveWorldConnection, op: ModeOp): Promise<void> {
    const state = await connection.request({op: "setMode", mode: MODE_OF_OP[op]});
    print(request, stateText(state), state);
}

async function runWorldOp(request: WorldRequest): Promise<void> {
    const {op, positionals, project} = request;
    if (op === "start") return await startWorld(request);
    const componentOrNone = op === "get" && positionals[FIELD_POSITION] !== undefined ? liveComponentPathOf(positionals[FIELD_POSITION]) : undefined;
    if (op === "set") liveComponentPathOf(positionals[FIELD_POSITION]);
    requireScope(request.options, ["all"], op === "get" && componentOrNone?.keyOrNone === undefined, "world get <entity> [Type]");
    const count = op === "step" ? stepCountOf(positionals[COUNT_POSITION]) : ONE_STEP;
    const connection = connectLiveWorld(project);
    switch (op) {
        case "status":
            return await showStatus(request, connection);
        case "stop":
            await stopLiveWorld(connection);
            return print(request, `stopped the world for ${project.label} (process ${connection.record.pid})`, {stopped: true, pid: connection.record.pid});
        case "entities":
            return printInspection(request, liveEntityTree(await connection.request({op: "listEntities"})));
        case "get":
            return printInspection(request, await getEntity(request, connection, componentOrNone));
        case "set":
            return await setField(request, connection);
        case "step":
            return await step(request, connection, count);
        case "play":
        case "pause":
        case "edit":
            return await changeMode(request, connection, op);
    }
}

export async function worldCommand(args: readonly string[]): Promise<CommandResult> {
    const [op, ...rest] = args;
    if (op === undefined || op.startsWith(OPTION_PREFIX)) throw usageError(`jsengine world needs an operation first; use one of ${WORLD_OPS.join(", ")}`);
    if (!isWorldOp(op)) throw usageError(`unknown world operation "${op}"; use one of ${WORLD_OPS.join(", ")}`);
    const {positionals, options} = parseArguments(`world ${op}`, rest, OPTIONS);
    requireScope(options, ["backend", "scene"], op === "start", "world start");
    requireArgumentCount(op, positionals);
    await runWorldOp({op, positionals, options, project: liveWorldProjectOf(options)});
    return EXIT_SUCCESS;
}
