import {BLUEPRINT_TRACE_DEFINE} from "../engine/blueprints/blueprintTraceCalls";
import {PLATFORM_FEATURE_CONSTANTS, PLATFORM_FEATURES} from "../engine/platform/platform";
import type {PlatformFeature} from "../engine/platform/platform";
import {PROJECT_TARGETS, SERVER_TARGET, TARGET_DEFAULT_BACKENDS, TARGET_RENDER_BACKENDS} from "../engine/project/projectTargets";
import type {ProjectTarget, ServerTarget} from "../engine/project/projectTargets";
import {RENDER_BACKEND_KINDS} from "../engine/rendering/renderBackend";
import type {RenderBackendKind} from "../engine/rendering/renderBackend";
import {usageError} from "./cliArguments";
import type {OptionSpec} from "./cliArguments";

export type Target = "web" | "window" | "terminal" | "editor";
export type RunTarget = ProjectTarget | ServerTarget;
export const HOSTED_SERVER_TARGET = "hosted server";
export const LASTING_WORLD_TARGET = "lasting world";
export type CheckedTarget = RunTarget | typeof HOSTED_SERVER_TARGET | typeof LASTING_WORLD_TARGET;
export type HostTarget = "web" | "window";
export type EditTarget = HostTarget | "terminal";

export const DEFAULT_TARGET: Target = "web";
const BLUEPRINT_TRACE_IN_GAMES = false;
const BLUEPRINT_TRACE_IN_EDITOR = true;
export const RUN_TARGETS: readonly RunTarget[] = [...PROJECT_TARGETS, SERVER_TARGET];
export const BUILD_TARGETS: readonly Target[] = ["web", "window", "terminal", "editor"];
export const HOST_TARGETS: readonly HostTarget[] = ["web", "window"];
export const EDIT_TARGETS: readonly EditTarget[] = [...HOST_TARGETS, "terminal"];

export const DEFAULT_SIMULATED_TARGET: ProjectTarget = "web";

export const BACKEND_OPTION: OptionSpec = {kind: "value", values: RENDER_BACKEND_KINDS};
export const PROJECT_OPTION: OptionSpec = {kind: "value"};
export const SIMULATE_OPTION: OptionSpec = {kind: "value", values: PROJECT_TARGETS};

export interface EditorSimulation {
    readonly target: ProjectTarget;
    readonly backend: RenderBackendKind;
}

interface TargetBackends {
    readonly backends: readonly RenderBackendKind[];
    readonly defaultBackend: RenderBackendKind;
    readonly limit: string;
}

const TARGET_BACKENDS: Readonly<Record<Target, TargetBackends>> = {
    web: {backends: TARGET_RENDER_BACKENDS.web, defaultBackend: TARGET_DEFAULT_BACKENDS.web, limit: "the web target renders cells, pixels or gpu"},
    window: {backends: TARGET_RENDER_BACKENDS.window, defaultBackend: TARGET_DEFAULT_BACKENDS.window, limit: "the window target renders cells, pixels or gpu"},
    terminal: {backends: TARGET_RENDER_BACKENDS.terminal, defaultBackend: TARGET_DEFAULT_BACKENDS.terminal, limit: "the terminal renders cells only"},
    editor: {backends: RENDER_BACKEND_KINDS, defaultBackend: "gpu", limit: "the editor renders cells, pixels or gpu"},
};

const BROWSER_FEATURES: readonly PlatformFeature[] = ["dom", "workers", "sharedMemory", "gpu", "audio"];

export const TARGET_FEATURES: Readonly<Record<CheckedTarget, readonly PlatformFeature[]>> = {
    web: BROWSER_FEATURES,
    window: BROWSER_FEATURES,
    terminal: ["node", "workers", "sharedMemory"],
    server: ["node", "bun"],
    [HOSTED_SERVER_TARGET]: ["node", "sharedMemory"],
    [LASTING_WORLD_TARGET]: ["node", "bun", "sharedMemory"],
};

export function featureConstantValues(target: CheckedTarget): ReadonlyMap<string, boolean> {
    const provided = TARGET_FEATURES[target];
    return new Map(PLATFORM_FEATURES.map(feature => [PLATFORM_FEATURE_CONSTANTS[feature], provided.includes(feature)]));
}

export function featureDefines(target: CheckedTarget): Record<string, string> {
    const features = Object.fromEntries([...featureConstantValues(target)].map(([name, value]) => [name, JSON.stringify(value)]));
    return {...features, [BLUEPRINT_TRACE_DEFINE]: JSON.stringify(BLUEPRINT_TRACE_IN_GAMES)};
}

export function editorWorkerDefines(target: RunTarget): Record<string, string> {
    return {...featureDefines(target), [BLUEPRINT_TRACE_DEFINE]: JSON.stringify(BLUEPRINT_TRACE_IN_EDITOR)};
}

export function targetOf<T extends Target | RunTarget>(value: string | undefined, allowed: readonly T[]): T {
    const requested = value ?? DEFAULT_TARGET;
    const target = allowed.find(each => each === requested);
    if (target === undefined) throw usageError(`--target ${requested} is not available here; use one of ${allowed.join(", ")}`);
    return target;
}

export function simulatedTargetOf(value: string | undefined): ProjectTarget {
    const requested = value ?? DEFAULT_SIMULATED_TARGET;
    const target = PROJECT_TARGETS.find(each => each === requested);
    if (target === undefined) throw usageError(`--simulate ${requested} is not a target; use one of ${PROJECT_TARGETS.join(", ")}`);
    return target;
}

export function editorSimulationOf(simulate: string | undefined, backend: string | undefined): EditorSimulation {
    const target = simulatedTargetOf(simulate);
    return {target, backend: backendFor(target, backend)};
}

export function backendFor(target: Target, requested: string | undefined, configured?: RenderBackendKind): RenderBackendKind {
    const rule = TARGET_BACKENDS[target];
    if (requested === undefined) return configured ?? rule.defaultBackend;
    const backend = rule.backends.find(kind => kind === requested);
    if (backend === undefined) throw usageError(`${rule.limit}; drop --backend ${requested} or use --backend ${rule.defaultBackend}`);
    return backend;
}
