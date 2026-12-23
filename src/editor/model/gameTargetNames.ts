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
