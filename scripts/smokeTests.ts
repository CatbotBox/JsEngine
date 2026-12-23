import {runCli} from "../src/toolchain/cli";
import {EXIT_SUCCESS, EXIT_USAGE} from "../src/toolchain/cliArguments";
import type {CommandResult} from "../src/toolchain/commands/command";
import {editorAppFolder, sampleProjectPaths, separatelyBuiltProjectPaths} from "../src/toolchain/projectSites";

type SmokeSuite = "window" | "editor";
type SmokeBackend = "cells" | "pixels" | "gpu";

interface SmokeRun {
    readonly command: "run" | "edit";
    readonly project: string;
    readonly backend: SmokeBackend;
    readonly steps?: string;
}

interface SmokeBatch {
    readonly build: readonly string[];
    readonly runs: readonly SmokeRun[];
}

const SUITES: readonly SmokeSuite[] = ["window", "editor"];
const DEFAULT_SUITE: SmokeSuite = "window";
const BACKEND_FLAG_PREFIX = "--backend=";
const DEVICE_PIXEL_RATIO_FLAG_PREFIX = "--device-pixel-ratio=";
const GAME_BACKENDS: readonly SmokeBackend[] = ["cells", "pixels"];
const EDITOR_DEFAULT_BACKEND: SmokeBackend = "gpu";
const EDITOR_GPU_PROJECT_ORDER: readonly string[] = ["demo/3d", "demo/2d", "demo/swarm", "demo/audio"];
const EDITOR_PIXELS_PROJECT_ORDER: readonly string[] = ["demo/2d", "demo/3d", "demo/swarm", "demo/audio"];
const PLAY_THEN_STOP_STEPS = "key:Ctrl+P;wait:3000;key:Ctrl+P;wait:1000";
const USAGE = "usage: bun scripts/smokeTests.ts [window|editor] [--backend=cells|pixels|gpu] [--device-pixel-ratio=<n>]";
const SHOWCASE_WINDOW_BUILD: readonly string[] = ["build", "--target", "window"];

function projectWindowBuild(project: string): readonly string[] {
    return [...SHOWCASE_WINDOW_BUILD, "--project", project];
}

function windowRuns(projects: readonly string[], backend: SmokeBackend | undefined): SmokeRun[] {
    const backends = backend === undefined ? GAME_BACKENDS : [backend];
    return backends.flatMap(each => projects.map((project): SmokeRun => ({command: "run", project, backend: each})));
}

function windowBatches(backend: SmokeBackend | undefined): SmokeBatch[] {
    const samples: SmokeBatch = {build: SHOWCASE_WINDOW_BUILD, runs: windowRuns(sampleProjectPaths(), backend)};
    return [...separatelyBuiltProjectPaths().map(project => ({build: projectWindowBuild(project), runs: windowRuns([project], backend)})), samples];
}

function failWith(exitCode: CommandResult): void {
    process.exitCode = typeof exitCode === "number" ? exitCode : EXIT_USAGE;
}

function editorRuns(backend: SmokeBackend = EDITOR_DEFAULT_BACKEND): SmokeRun[] {
    const order = backend === EDITOR_DEFAULT_BACKEND ? EDITOR_GPU_PROJECT_ORDER : EDITOR_PIXELS_PROJECT_ORDER;
    return order.map(project => ({command: "edit", project, backend, steps: PLAY_THEN_STOP_STEPS}));
}

interface SmokeArguments {
    readonly suite: SmokeSuite;
    readonly backend?: SmokeBackend;
    readonly devicePixelRatio?: string;
}

function parseArguments(args: readonly string[]): SmokeArguments | undefined {
    const backendArgument = args.find(arg => arg.startsWith(BACKEND_FLAG_PREFIX));
    const backend = backendArgument?.slice(BACKEND_FLAG_PREFIX.length) as SmokeBackend | undefined;
    const ratioArgument = args.find(arg => arg.startsWith(DEVICE_PIXEL_RATIO_FLAG_PREFIX));
    const devicePixelRatio = ratioArgument?.slice(DEVICE_PIXEL_RATIO_FLAG_PREFIX.length);
    const positional = args.filter(arg => !arg.startsWith("--"));
    const suite = (positional[0] ?? DEFAULT_SUITE) as SmokeSuite;
    const flagCount = [backendArgument, ratioArgument].filter(argument => argument !== undefined).length;
    const known = SUITES.includes(suite) && positional.length <= 1 && args.length === positional.length + flagCount;
    return known ? {suite, ...(backend === undefined ? {} : {backend}), ...(devicePixelRatio === undefined ? {} : {devicePixelRatio})} : undefined;
}

function stepsFlags(steps: string | undefined): readonly string[] {
    return steps === undefined ? [] : ["--smoke-steps", steps];
}

function ratioFlags(devicePixelRatio: string | undefined): readonly string[] {
    return devicePixelRatio === undefined ? [] : ["--device-pixel-ratio", devicePixelRatio];
}

async function main(): Promise<void> {
    const parsed = parseArguments(process.argv.slice(2));
    if (parsed === undefined) {
        console.error(USAGE);
        process.exitCode = EXIT_USAGE;
        return;
    }
    const batches = parsed.suite === "window" ? windowBatches(parsed.backend) : [{build: projectWindowBuild(editorAppFolder()), runs: editorRuns(parsed.backend)}];
    for (const batch of batches) {
        const built = await runCli(batch.build);
        if (built !== EXIT_SUCCESS) {
            failWith(built);
            return;
        }
        for (const run of batch.runs) {
            const exitCode = await runCli([run.command, "--target", "window", "--project", run.project, "--backend", run.backend, "--smoke", "--no-build", ...stepsFlags(run.steps), ...ratioFlags(parsed.devicePixelRatio)]);
            if (exitCode !== EXIT_SUCCESS) {
                failWith(exitCode);
                return;
            }
        }
    }
}

void main();
