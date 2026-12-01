import {declaredTargets, targetSettingsOf} from "../../engine/project/projectTargets";
import type {ProjectTargets} from "../../engine/project/projectTargets";
import {isRenderBackendKind} from "../../engine/rendering/renderBackend";
import type {RenderBackendKind} from "../../engine/rendering/renderBackend";
import {chooseRenderBackend} from "../../hosts/web/renderBackendBootstrap";
import {GAME_TARGETS} from "../project/editorSettings";
import type {GameTarget, SimulatedTarget} from "../project/editorSettings";

export const RENDER_BACKEND_LABELS: Readonly<Record<RenderBackendKind, string>> = {
    cells: "Cells",
    pixels: "Pixels",
    gpu: "WebGPU",
};

export const SIMULATED_TARGET_LABELS: Readonly<Record<SimulatedTarget, string>> = {
    terminal: "Terminal",
    web: "Web",
    window: "Window",
};

export const PREFERRED_GAME_TARGET: GameTarget = {target: "web", backend: "gpu"};
export const BACKEND_OVERRIDE_TARGET: SimulatedTarget = "web";

const BACKEND_QUERY_PARAMETER = "backend";
export const GPU_BACKEND: RenderBackendKind = "gpu";
const GPU_FALLBACK_BACKEND: RenderBackendKind = "pixels";
const GPU_SCRIPT_AVAILABLE = true;
export const SINGLE_BACKEND = 1;
const TARGET_LABEL_PREFIX = "Target: ";

export interface WebGpuAvailability {
    readonly usable: boolean;
    readonly unusableReason: string;
}

export interface GameTargetChoice {
    readonly gameTarget: GameTarget;
    readonly fallbackReason?: string;
}

export function webGpuAvailability(usable: boolean): WebGpuAvailability {
    const fallback = chooseRenderBackend(GPU_BACKEND, {gpuScript: GPU_SCRIPT_AVAILABLE, webGpuUsable: false});
    return {usable, unusableReason: fallback.fallbackReason ?? ""};
}

export function backendsOf(target: SimulatedTarget): RenderBackendKind[] {
    return GAME_TARGETS.filter(known => known.target === target).map(known => known.backend);
}

export function gameTargetName(gameTarget: GameTarget): string {
    const target = SIMULATED_TARGET_LABELS[gameTarget.target];
    if (backendsOf(gameTarget.target).length === SINGLE_BACKEND) return target;
    return `${target} (${RENDER_BACKEND_LABELS[gameTarget.backend]})`;
}

export function gameTargetLabelText(gameTarget: GameTarget): string {
    return TARGET_LABEL_PREFIX + gameTargetName(gameTarget);
}

export function backendOverrideFromQuery(search: string): RenderBackendKind | undefined {
    const value = new URLSearchParams(search).get(BACKEND_QUERY_PARAMETER)?.trim();
    return isRenderBackendKind(value) ? value : undefined;
}

export function addressKeepingBackendOverride(pathname: string, search: string): string {
    const override = backendOverrideFromQuery(search);
    return override === undefined ? pathname : `${pathname}?${new URLSearchParams({[BACKEND_QUERY_PARAMETER]: override})}`;
}

export function gpuFallbackNotice(gameTarget: GameTarget, reason: string): string {
    return `The ${SIMULATED_TARGET_LABELS[gameTarget.target]} target with ${RENDER_BACKEND_LABELS[GPU_BACKEND]} is unavailable here: ${reason}; `
        + `the editor uses ${RENDER_BACKEND_LABELS[GPU_FALLBACK_BACKEND]} instead`;
}

export function projectGameTarget(targets: ProjectTargets | undefined): GameTarget {
    const target = declaredTargets(targets)[0] ?? PREFERRED_GAME_TARGET.target;
    const backends = backendsOf(target);
    const configured = targetSettingsOf(targets, target).backend;
    if (configured !== undefined && backends.includes(configured)) return {target, backend: configured};
    return {target, backend: backends.includes(PREFERRED_GAME_TARGET.backend) ? PREFERRED_GAME_TARGET.backend : backends[0]};
}

export function chooseGameTarget(remembered: GameTarget | undefined, search: string, webGpu: WebGpuAvailability, preferred: GameTarget = PREFERRED_GAME_TARGET): GameTargetChoice {
    const override = backendOverrideFromQuery(search);
    const requested = override === undefined ? remembered : {target: BACKEND_OVERRIDE_TARGET, backend: override};
    const wanted = requested ?? preferred;
    if (wanted.backend !== GPU_BACKEND || webGpu.usable) return {gameTarget: wanted};
    const gameTarget: GameTarget = {target: wanted.target, backend: GPU_FALLBACK_BACKEND};
    return requested === undefined ? {gameTarget} : {gameTarget, fallbackReason: webGpu.unusableReason};
}
