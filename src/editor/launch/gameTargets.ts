import {isRenderBackendKind} from "../../engine/rendering/renderBackend";
import type {RenderBackendKind} from "../../engine/rendering/renderBackend";
import {chooseRenderBackend} from "../../hosts/web/renderBackendBootstrap";
import {GPU_BACKEND, PREFERRED_GAME_TARGET, RENDER_BACKEND_LABELS, SIMULATED_TARGET_LABELS} from "../model/gameTargetNames";
import type {GameTarget, SimulatedTarget} from "../project/editorSettings";

export const BACKEND_OVERRIDE_TARGET: SimulatedTarget = "web";

const BACKEND_QUERY_PARAMETER = "backend";
const GPU_FALLBACK_BACKEND: RenderBackendKind = "pixels";
const GPU_SCRIPT_AVAILABLE = true;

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

export function webGpuTargetProblem(webGpu: WebGpuAvailability): (gameTarget: GameTarget) => string | undefined {
    return gameTarget => gameTarget.backend === GPU_BACKEND && !webGpu.usable ? webGpu.unusableReason : undefined;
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

export function chooseGameTarget(remembered: GameTarget | undefined, search: string, webGpu: WebGpuAvailability, preferred: GameTarget = PREFERRED_GAME_TARGET): GameTargetChoice {
    const override = backendOverrideFromQuery(search);
    const requested = override === undefined ? remembered : {target: BACKEND_OVERRIDE_TARGET, backend: override};
    const wanted = requested ?? preferred;
    if (wanted.backend !== GPU_BACKEND || webGpu.usable) return {gameTarget: wanted};
    const gameTarget: GameTarget = {target: wanted.target, backend: GPU_FALLBACK_BACKEND};
    return requested === undefined ? {gameTarget} : {gameTarget, fallbackReason: webGpu.unusableReason};
}
