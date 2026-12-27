import {join} from "path";
import {joinUrlProblem} from "../../engine/network/joinServer";
import {isPort, MAX_PORT, SERVER_TARGET} from "../../engine/project/projectTargets";
import {parseOptions, usageError} from "../cliArguments";
import {writeGeneratedFiles} from "../generate/generatedFiles";
import {reportGeneratedFiles} from "../generate/generatedFilesReport";
import {GameRuntime} from "../launch/runtimeCommands";
import {launchServer} from "../launch/serverLaunch";
import {launchTerminal} from "../launch/terminalLaunch";
import {DEVICE_PIXEL_RATIO_OPTION, devicePixelRatioOf, launchWindow} from "../launch/windowLaunch";
import {SERVER_MAIN_FILE, TERMINAL_MAIN_FILE} from "../projectLayout";
import {declaredServerTarget, declaredTargetDefaults, projectFolderOf} from "../project";
import {projectPagePath} from "../projectSites";
import {serveSite} from "../serve/devServer";
import {BACKEND_OPTION, backendFor, PROJECT_OPTION, RUN_TARGETS, targetOf} from "../targets";
import {KEEP_RUNNING, requireScope} from "./command";
import type {CommandResult} from "./command";

const OPTIONS = {
    project: PROJECT_OPTION,
    target: {kind: "value", values: RUN_TARGETS},
    backend: BACKEND_OPTION,
    node: {kind: "flag"},
    watch: {kind: "flag"},
    "no-build": {kind: "flag"},
    smoke: {kind: "flag"},
    screenshot: {kind: "value"},
    "smoke-steps": {kind: "value"},
    "device-pixel-ratio": DEVICE_PIXEL_RATIO_OPTION,
    port: {kind: "value"},
    join: {kind: "value"},
} as const;

const WHOLE_NUMBER = /^\d+$/;

function portOf(text: string | undefined): number | undefined {
    if (text === undefined) return undefined;
    const port = WHOLE_NUMBER.test(text) ? Number(text) : Number.NaN;
    if (!isPort(port)) throw usageError(`--port must be a whole number from 0 (any free port) to ${MAX_PORT}; got "${text}"`);
    return port;
}

function joinUrlOf(url: string | undefined): string | undefined {
    const problem = url === undefined ? undefined : joinUrlProblem(url);
    if (problem !== undefined) throw usageError(problem);
    return url;
}

export async function runCommand(args: readonly string[]): Promise<CommandResult> {
    const options = parseOptions("run", args, OPTIONS);
    const target = targetOf(options.value("target"), RUN_TARGETS);
    requireScope(options, ["backend"], target !== SERVER_TARGET, "--target web, window or terminal");
    requireScope(options, ["port"], target === SERVER_TARGET, `--target ${SERVER_TARGET}`);
    requireScope(options, ["node"], target === "terminal" || target === SERVER_TARGET, `--target terminal or ${SERVER_TARGET}`);
    requireScope(options, ["watch", "join"], target === "terminal", "--target terminal");
    requireScope(options, ["no-build"], target === "web" || target === "window", "--target web or window");
    requireScope(options, ["smoke", "screenshot", "smoke-steps"], target === "window", "--target window");
    requireScope(options, ["smoke-steps", "device-pixel-ratio"], options.flag("smoke"), "--smoke");
    if (options.flag("node") && options.flag("watch")) throw usageError("--watch runs under bun only; drop --node or --watch");
    const runtime = options.flag("node") ? GameRuntime.Node : GameRuntime.Bun;
    const port = portOf(options.value("port"));
    const joinUrl = joinUrlOf(options.value("join"));
    if (target !== SERVER_TARGET) backendFor(target, options.value("backend"));
    const folder = projectFolderOf(options.value("project"));
    if (target === SERVER_TARGET) {
        declaredServerTarget(folder);
        reportGeneratedFiles(writeGeneratedFiles(folder), "regenerate");
        return await launchServer(join(folder, SERVER_MAIN_FILE), {runtime, port});
    }
    const defaults = declaredTargetDefaults(folder, target);
    if (target === "terminal") {
        reportGeneratedFiles(writeGeneratedFiles(folder), "regenerate");
        return await launchTerminal(join(folder, TERMINAL_MAIN_FILE), {runtime, watch: options.flag("watch"), joinUrl});
    }
    const page = projectPagePath(folder, backendFor(target, options.value("backend"), defaults.backend), defaults.pixelScale);
    const build = !options.flag("no-build");
    if (target === "window") return await launchWindow({page, build, project: folder, hostingProjectOrNone: folder, smoke: options.flag("smoke"), screenshot: options.value("screenshot"), smokeSteps: options.value("smoke-steps"), devicePixelRatio: devicePixelRatioOf(options)});
    await serveSite({prod: false, build, isolated: true, open: page, project: folder});
    return KEEP_RUNNING;
}
