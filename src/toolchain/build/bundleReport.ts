import {join} from "path";
import {RENDER_BACKEND_KINDS} from "../../engine/rendering/renderBackend";
import type {RenderBackendKind} from "../../engine/rendering/renderBackend";
import {DEV_RELOAD_DEFINE} from "../../hosts/web/devReload";
import {CliError} from "../cliArguments";
import {checkedProjectPaths} from "../projectSites";
import {TERMINAL_MAIN_FILE, WEB_PAGE_BOOTSTRAP_FILE, webPageMainFile, webWorkerMainFile} from "../projectLayout";
import {REPO_ROOT, repoRelative} from "../repoPaths";
import {featureDefines} from "../targets";
import type {RunTarget} from "../targets";
import type {BundleRecord} from "./bundleBaseline";
import {bundleLogLines} from "./bundleLogs";
import {bundleInputsOf, bundleProjectCode, requireMetafile} from "./bundleMetafile";
import type {MetafileBuildConfig} from "./bundleMetafile";
import type {FeatureCheckBundle} from "./featureDetection";
import {TERMINAL_BUNDLE_BANNER, TERMINAL_BUNDLE_DEFINES} from "./terminalBundleFolder";

type BundleTarget = Extract<RunTarget, "terminal" | "web">;
type BundleBackend = RenderBackendKind | typeof ANY_BACKEND;
type BundleRole = "main" | "bootstrap" | "page" | "worker";
type BunBuildTarget = "bun" | "browser";

interface BundleSpec {
    readonly project: string;
    readonly folder: string;
    readonly target: BundleTarget;
    readonly backend: BundleBackend;
    readonly role: BundleRole;
    readonly entry: string;
    readonly buildTarget: BunBuildTarget;
}

export interface BuiltBundle {
    readonly record: BundleRecord;
    readonly features: FeatureCheckBundle;
}

const ANY_BACKEND = "all";
const TERMINAL_BACKEND: RenderBackendKind = "cells";
const NO_BANNER = "";
const MINIFIED_DEV_RELOAD = JSON.stringify(false);

function compareText(a: string, b: string): number {
    return a < b ? -1 : a > b ? 1 : 0;
}

function bundleKey(spec: BundleSpec): string {
    return `${spec.project} ${spec.target} ${spec.backend} ${spec.role}`;
}

function projectBundles(project: string): BundleSpec[] {
    const folder = join(REPO_ROOT, ...project.split("/"));
    const spec = (target: BundleTarget, backend: BundleBackend, role: BundleRole, file: string, buildTarget: BunBuildTarget): BundleSpec =>
        ({project, folder, target, backend, role, entry: join(folder, file), buildTarget});
    return [
        spec("terminal", TERMINAL_BACKEND, "main", TERMINAL_MAIN_FILE, "bun"),
        spec("web", ANY_BACKEND, "bootstrap", WEB_PAGE_BOOTSTRAP_FILE, "browser"),
        ...RENDER_BACKEND_KINDS.flatMap(backend => [
            spec("web", backend, "page", webPageMainFile(backend), "browser"),
            spec("web", backend, "worker", webWorkerMainFile(backend), "browser"),
        ]),
    ];
}

function checkedProjectBundles(): BundleSpec[] {
    return checkedProjectPaths().flatMap(projectBundles);
}

async function buildBundle(spec: BundleSpec): Promise<BuiltBundle> {
    const runsInTerminal = spec.target === "terminal";
    const config: MetafileBuildConfig = {
        entrypoints: [spec.entry],
        target: spec.buildTarget,
        minify: true,
        metafile: true,
        throw: false,
        define: {[DEV_RELOAD_DEFINE]: MINIFIED_DEV_RELOAD, ...(runsInTerminal ? TERMINAL_BUNDLE_DEFINES : {}), ...featureDefines(spec.target)},
        banner: runsInTerminal ? TERMINAL_BUNDLE_BANNER : NO_BANNER,
    };
    const result = await bundleProjectCode(spec.folder, config);
    const key = bundleKey(spec);
    if (!result.success) throw new CliError(`bundling ${key} (${repoRelative(spec.entry)}) failed:`, bundleLogLines(result.logs));
    const inputs = bundleInputsOf(spec.entry, requireMetafile(result, key));
    const minifiedBytes = result.outputs.reduce((sum, output) => sum + output.size, 0);
    return {
        record: {key, modules: inputs.modules.map(repoRelative).sort(compareText), minifiedBytes},
        features: {...inputs, name: key, target: spec.target},
    };
}

export async function buildCheckedProjectBundles(): Promise<BuiltBundle[]> {
    const bundles: BuiltBundle[] = [];
    for (const spec of checkedProjectBundles()) bundles.push(await buildBundle(spec));
    return bundles;
}
