import {declaredTargets, targetSettingsOf} from "../../engine/project/projectTargets";
import type {ProjectTargets} from "../../engine/project/projectTargets";
import type {RenderBackendKind} from "../../engine/rendering/renderBackend";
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
export const GPU_BACKEND: RenderBackendKind = "gpu";
export const SINGLE_BACKEND = 1;

const TARGET_LABEL_PREFIX = "Target: ";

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

export function switchedTargetSummary(gameTarget: GameTarget): string {
    return `Switched to ${gameTargetLabelText(gameTarget)}`;
}

export function projectGameTarget(targets: ProjectTargets | undefined): GameTarget {
    const target = declaredTargets(targets)[0] ?? PREFERRED_GAME_TARGET.target;
    const backends = backendsOf(target);
    const configured = targetSettingsOf(targets, target).backend;
    if (configured !== undefined && backends.includes(configured)) return {target, backend: configured};
    return {target, backend: backends.includes(PREFERRED_GAME_TARGET.backend) ? PREFERRED_GAME_TARGET.backend : backends[0]};
}
