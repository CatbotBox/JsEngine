import {GAME_VIEW_PACING_LOG_PREFIX, GAME_VIEW_PACING_PARAMETER, gameViewPacingText} from "../src/editor/model/gameViewPacing";
import type {GameViewPacingReport} from "../src/editor/model/gameViewPacing";
import {SharedBuilds, sharingFlags} from "../src/editor/desktop";
import type {EditorSharing} from "../src/editor/desktop";
import {requireTargetFeatures} from "../src/toolchain/build/featureReport";
import {electronEnvironment} from "../src/toolchain/build/windowBuild";
import {EXIT_USAGE} from "../src/toolchain/cliArguments";
import {editorAppWindowLaunchFor} from "../src/toolchain/commands/edit";
import {buildWindowSite} from "../src/toolchain/launch/windowLaunch";
import {builtProjectSite, editorAppFolder, withQueryParameter} from "../src/toolchain/projectSites";
import {REPO_ROOT, WEB_DIST} from "../src/toolchain/repoPaths";
import {xDisplayWithWindowManagerFor} from "./uiBackends/xDisplay";

const EXIT_SUCCESS = 0;
const EXIT_FAILURE = 1;
const SAMPLED_FRAMES = 600;
const DEFAULT_PROJECTS: readonly string[] = ["demo/swarm", "demo/3d"];
const DEFAULT_BACKENDS: readonly string[] = ["gpu", "pixels"];
const PROJECT_FLAG_PREFIX = "--project=";
const BACKEND_FLAG_PREFIX = "--backend=";
const USAGE = "usage: bun scripts/measureGameViewPacing.ts [--project=<demo folder>]... [--backend=gpu|pixels]...";
const RUN_TIMEOUT_MS = 240_000;
const SMOKE_STEPS_FLAG = `--smoke-steps=wait:${RUN_TIMEOUT_MS}`;
const NO_SANDBOX_SWITCH = "--no-sandbox";
const OWNERS_EDITOR: EditorSharing = {terms: {host: "127.0.0.1", port: 0, builds: SharedBuilds.Refused}};
const ENABLE_LOGGING = "1";
const REPORT_END = "}";
const OUTPUT_TAIL_LINES = 20;

interface PacingCase {
    readonly project: string;
    readonly backend: string;
}

interface PacingRun {
    readonly reportOrNone: GameViewPacingReport | undefined;
    readonly outputTail: string;
}

function flagValuesOf(args: readonly string[], prefix: string, defaults: readonly string[]): readonly string[] {
    const values = args.filter(arg => arg.startsWith(prefix)).map(arg => arg.slice(prefix.length));
    return values.length === 0 ? defaults : values;
}

function casesOf(args: readonly string[]): readonly PacingCase[] | undefined {
    if (args.some(arg => !arg.startsWith(PROJECT_FLAG_PREFIX) && !arg.startsWith(BACKEND_FLAG_PREFIX))) return undefined;
    const projects = flagValuesOf(args, PROJECT_FLAG_PREFIX, DEFAULT_PROJECTS), backends = flagValuesOf(args, BACKEND_FLAG_PREFIX, DEFAULT_BACKENDS);
    return projects.flatMap(project => backends.map(backend => ({project, backend})));
}

function reportOfLine(line: string): GameViewPacingReport | undefined {
    const start = line.indexOf(GAME_VIEW_PACING_LOG_PREFIX), end = line.lastIndexOf(REPORT_END);
    if (start < 0 || end < start) return undefined;
    return JSON.parse(line.slice(start + GAME_VIEW_PACING_LOG_PREFIX.length, end + REPORT_END.length)) as GameViewPacingReport;
}

async function reportOfOutput(output: ReadableStream<Uint8Array>, lines: string[]): Promise<GameViewPacingReport | undefined> {
    const decoder = new TextDecoder();
    let pending = "";
    for await (const chunk of output) {
        pending += decoder.decode(chunk, {stream: true});
        const complete = pending.split("\n");
        pending = complete.pop() ?? "";
        for (const line of complete) {
            lines.push(line);
            const report = reportOfLine(line);
            if (report !== undefined) return report;
        }
    }
    return undefined;
}

async function measured(mainProcess: string, displayOrNone: string | undefined, {project, backend}: PacingCase): Promise<PacingRun> {
    const {page} = editorAppWindowLaunchFor(project, backend);
    const pacedPage = withQueryParameter(page, GAME_VIEW_PACING_PARAMETER, String(SAMPLED_FRAMES));
    const environment = {...electronEnvironment(), ELECTRON_ENABLE_LOGGING: ENABLE_LOGGING, ...(displayOrNone === undefined ? {} : {DISPLAY: displayOrNone})};
    const electron = require("electron") as string;
    const child = Bun.spawn([electron, mainProcess, `--dist=${WEB_DIST}`, `--page=${pacedPage}`, `--repo=${REPO_ROOT}`, `--bun=${process.execPath}`, "--smoke", SMOKE_STEPS_FLAG, NO_SANDBOX_SWITCH, ...sharingFlags(OWNERS_EDITOR)], {
        env: environment, stdout: "ignore", stderr: "pipe",
    });
    const timer = setTimeout(() => child.kill(), RUN_TIMEOUT_MS);
    const lines: string[] = [];
    const reportOrNone = await reportOfOutput(child.stderr, lines);
    clearTimeout(timer);
    child.kill();
    await child.exited;
    return {reportOrNone, outputTail: lines.slice(-OUTPUT_TAIL_LINES).join("\n")};
}

async function main(): Promise<number> {
    const cases = casesOf(process.argv.slice(2));
    if (cases === undefined) {
        console.error(USAGE);
        return EXIT_USAGE;
    }
    const display = await xDisplayWithWindowManagerFor(process.env.DISPLAY);
    if ("skipReason" in display) {
        console.log(`game view pacing skipped: ${display.skipReason}`);
        return EXIT_SUCCESS;
    }
    try {
        const app = editorAppFolder();
        const built = await buildWindowSite(app);
        requireTargetFeatures(built.features);
        builtProjectSite(WEB_DIST, app);
        console.log(`game view pacing on ${display.description}, ${SAMPLED_FRAMES} editor frames in play per case`);
        let failed = false;
        for (const pacingCase of cases) {
            const {reportOrNone, outputTail} = await measured(built.mainProcess, display.nameOrNone, pacingCase);
            const label = `${pacingCase.project} on ${pacingCase.backend}`;
            if (reportOrNone === undefined) {
                failed = true;
                console.log(`${label}: no report within ${RUN_TIMEOUT_MS} ms\n${outputTail}`);
            } else {
                console.log(`${label}: ${gameViewPacingText(reportOrNone)}`);
            }
        }
        return failed ? EXIT_FAILURE : EXIT_SUCCESS;
    } finally {
        display.stop();
    }
}

process.exit(await main());
