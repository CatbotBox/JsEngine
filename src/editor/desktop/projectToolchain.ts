import {spawn} from "child_process";
import {existsSync} from "fs";
import {delimiter, join, resolve} from "path";
import type {ProjectTarget} from "../../engine/project/projectTargets";
import {isBlueprintReportResponse} from "../project/blueprintReportApi";
import type {BlueprintReportRequest, BlueprintReportResponse} from "../project/blueprintReportApi";
import type {GameTarget} from "../project/editorSettings";
import {isGenerateProjectReport, isTargetFeatureReport, PACKAGED_TARGET} from "../project/projectServerApi";
import type {GenerateProjectReport, PackageResult, TargetFeatureReport, TargetReportResult} from "../project/projectServerApi";
import type {ToolchainServerClient} from "./toolchainServerClient";
import {toolchainCliPath} from "./toolchainServerProcess";
import {TOOLCHAIN_SERVER_COMMAND} from "./toolchainServerProtocol";
import {errorText} from "../../engine/debugging/errorText";

export type BunLocation = {readonly path: string} | {readonly unavailableReason: string};

export interface ToolchainOutput {
    readonly stdout: string;
    readonly stderr: string;
    readonly exitCode: number | null;
}

export type ToolchainRunner = (repoRoot: string, bunPath: string, args: readonly string[]) => Promise<ToolchainOutput>;

export interface ControlsBuildReport {
    readonly bundlePath: string;
    readonly inputs: readonly string[];
}

export type ProjectWorkerBuildReport =
    | {
        readonly ok: true;
        readonly bundlePath: string;
        readonly editorExtensions?: ControlsBuildReport;
        readonly inputs: readonly string[];
        readonly warnings: readonly string[];
        readonly typeDiagnostics?: readonly string[];
        readonly generatedFiles: readonly string[];
    }
    | {readonly ok: false; readonly errors: readonly string[]; readonly generatedFiles: readonly string[]};

export interface ProjectGenerateRequest {
    readonly repoRoot: string;
    readonly bunPath: string;
    readonly folder: string;
}

export interface ProjectBuildRequest extends ProjectGenerateRequest {
    readonly gameTarget: GameTarget;
}

export interface ProjectTargetRequest extends ProjectGenerateRequest {
    readonly target: ProjectTarget;
}

export type ProjectBuildOutcome = ProjectWorkerBuildReport;

const BUILD_COMMAND = "build";
const PACKAGE_COMMAND = "package";
const TARGET_ARGUMENT = "--target";
const REPORT_JSON_ARGUMENTS: readonly string[] = ["--report", "json"];
export const EXIT_SUCCESS = 0;
const LINE_BREAKS = /\r?\n/;
const NOT_FOUND_INDEX = -1;
export const PROJECT_ARGUMENT = "--project";

function bunExecutableName(): string {
    return process.platform === "win32" ? "bun.exe" : "bun";
}

export function locateBun(explicitPath?: string): BunLocation {
    if (explicitPath !== undefined && existsSync(explicitPath)) return {path: explicitPath};
    if (process.versions.bun !== undefined) return {path: process.execPath};
    const name = bunExecutableName();
    for (const directory of (process.env.PATH ?? "").split(delimiter)) {
        if (directory.length === 0) continue;
        const candidate = join(directory, name);
        if (existsSync(candidate)) return {path: candidate};
    }
    return {unavailableReason: `bun is not on PATH, and building project code needs it (install it from https://bun.sh)`};
}

export function spawnToolchainCommand(repoRoot: string, bunPath: string, args: readonly string[]): Promise<ToolchainOutput> {
    const command = [toolchainCliPath(repoRoot), ...args];
    return new Promise((resolveRun, rejectRun) => {
        const child = spawn(bunPath, command, {
            cwd: repoRoot,
            stdio: ["ignore", "pipe", "pipe"],
            windowsHide: true,
        });
        let stdout = "";
        let stderr = "";
        child.stdout.setEncoding("utf8");
        child.stderr.setEncoding("utf8");
        child.stdout.on("data", (chunk: string) => stdout += chunk);
        child.stderr.on("data", (chunk: string) => stderr += chunk);
        child.on("error", rejectRun);
        child.on("close", exitCode => resolveRun({stdout, stderr, exitCode}));
    });
}

export function linesOf(text: string): string[] {
    return text.split(LINE_BREAKS).map(line => line.trimEnd()).filter(line => line.trim().length > 0);
}

function isJsonLine(line: string): boolean {
    try {
        JSON.parse(line);
        return true;
    } catch {
        return false;
    }
}

export function failedTargetReport(target: ProjectTarget, errors: readonly string[]): TargetFeatureReport {
    return {ok: false, target, bundles: [], errors};
}

function isStringArray(value: unknown): value is readonly string[] {
    return Array.isArray(value) && value.every(item => typeof item === "string");
}

function isControlsBuildReport(value: unknown): value is ControlsBuildReport {
    if (typeof value !== "object" || value === null) return false;
    const {bundlePath, inputs} = value as {readonly bundlePath?: unknown; readonly inputs?: unknown};
    return typeof bundlePath === "string" && isStringArray(inputs);
}

function isBuildReport(value: unknown): value is ProjectWorkerBuildReport {
    if (typeof value !== "object" || value === null) return false;
    const report = value as {ok?: unknown, bundlePath?: unknown, editorExtensions?: unknown, inputs?: unknown, warnings?: unknown, typeDiagnostics?: unknown, errors?: unknown, generatedFiles?: unknown};
    if (!isStringArray(report.generatedFiles)) return false;
    const controlsValid = report.editorExtensions === undefined || isControlsBuildReport(report.editorExtensions);
    const diagnosticsValid = report.typeDiagnostics === undefined || isStringArray(report.typeDiagnostics);
    const succeeded = report.ok === true && typeof report.bundlePath === "string" && controlsValid && diagnosticsValid && isStringArray(report.inputs) && isStringArray(report.warnings);
    return succeeded || (report.ok === false && isStringArray(report.errors));
}

export async function generateProjectFiles(request: ProjectGenerateRequest, toolchain: ToolchainServerClient): Promise<GenerateProjectReport> {
    let report: unknown;
    try {
        report = await toolchain.generate(resolve(request.folder));
    } catch (error) {
        return {ok: false, errors: [`Could not run ${request.bunPath}: ${errorText(error)}`]};
    }
    if (isGenerateProjectReport(report)) return report;
    return {ok: false, errors: [`jsengine ${TOOLCHAIN_SERVER_COMMAND} answered without a generate report`]};
}

export async function reportBlueprint(folder: string, request: BlueprintReportRequest, toolchain: ToolchainServerClient): Promise<BlueprintReportResponse> {
    const report = await toolchain.blueprintReport(resolve(folder), request);
    if (isBlueprintReportResponse(report)) return report;
    throw new Error(`jsengine ${TOOLCHAIN_SERVER_COMMAND} answered without a blueprint report`);
}

export async function buildProjectEditorWorker(request: ProjectBuildRequest, toolchain: ToolchainServerClient): Promise<ProjectBuildOutcome> {
    let report: unknown;
    try {
        report = await toolchain.buildEditor(resolve(request.folder), request.gameTarget);
    } catch (error) {
        return {ok: false, errors: [`Could not run ${request.bunPath}: ${errorText(error)}`], generatedFiles: []};
    }
    if (isBuildReport(report)) return report.ok ? {...report, inputs: report.inputs.map(input => resolve(input))} : report;
    return {ok: false, errors: [`jsengine ${TOOLCHAIN_SERVER_COMMAND} answered without a build report`], generatedFiles: []};
}

export async function checkProjectTarget(request: ProjectTargetRequest, runToolchain: ToolchainRunner = spawnToolchainCommand): Promise<TargetReportResult> {
    const {target} = request;
    let run: ToolchainOutput;
    try {
        run = await runToolchain(request.repoRoot, request.bunPath, [BUILD_COMMAND, TARGET_ARGUMENT, target, ...REPORT_JSON_ARGUMENTS, PROJECT_ARGUMENT, resolve(request.folder)]);
    } catch (error) {
        return {report: failedTargetReport(target, [`Could not run ${request.bunPath}: ${errorText(error)}`]), output: []};
    }
    const stdoutLines = linesOf(run.stdout);
    const reportIndex = stdoutLines.findLastIndex(isJsonLine);
    const report: unknown = reportIndex === NOT_FOUND_INDEX ? undefined : JSON.parse(stdoutLines[reportIndex]);
    const output = stdoutLines.filter((_, index) => index !== reportIndex);
    if (isTargetFeatureReport(report) && report.target === target) return {report, output: [...output, ...linesOf(run.stderr)]};
    const exited = `jsengine build --target ${target} exited with ${run.exitCode}`;
    const stderrLines = linesOf(run.stderr);
    return {report: failedTargetReport(target, stderrLines.length === 0 ? [`${exited} and no report`] : [`${exited}:`, ...stderrLines]), output};
}

export async function packageProjectWindow(request: ProjectGenerateRequest, runToolchain: ToolchainRunner = spawnToolchainCommand): Promise<PackageResult> {
    let run: ToolchainOutput;
    try {
        run = await runToolchain(request.repoRoot, request.bunPath, [PACKAGE_COMMAND, TARGET_ARGUMENT, PACKAGED_TARGET, PROJECT_ARGUMENT, resolve(request.folder)]);
    } catch (error) {
        return {ok: false, output: [`Could not run ${request.bunPath}: ${errorText(error)}`]};
    }
    return {ok: run.exitCode === EXIT_SUCCESS, output: [...linesOf(run.stdout), ...linesOf(run.stderr)]};
}
