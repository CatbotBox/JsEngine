import type {RenderBackendKind} from "../../engine/rendering/renderBackend";
import type {GameTarget, SimulatedTarget} from "../project/editorSettings";
import {RENDER_BACKEND_LABELS} from "./gameTargetNames";
import type {ProjectWorldTargetChoice} from "./projectWorldOpening";

const PROJECT_WORLD_SIMULATED_TARGET: SimulatedTarget = "web";

export function projectWorldTarget(backend: RenderBackendKind): GameTarget {
    return {target: PROJECT_WORLD_SIMULATED_TARGET, backend};
}

export function projectWorldTargetProblem(hostBackend: RenderBackendKind, gameTarget: GameTarget): string | undefined {
    if (gameTarget.backend === hostBackend) return undefined;
    const host = RENDER_BACKEND_LABELS[hostBackend];
    return `The editor app runs on ${host} here, and its Game view shows only ${host} targets; ${RENDER_BACKEND_LABELS[gameTarget.backend]} needs the editor app on ${RENDER_BACKEND_LABELS[gameTarget.backend]}`;
}

export function projectWorldTargetChoice(hostBackend: RenderBackendKind): ProjectWorldTargetChoice {
    return rememberedOrNone => rememberedOrNone !== undefined && projectWorldTargetProblem(hostBackend, rememberedOrNone) === undefined ? rememberedOrNone : projectWorldTarget(hostBackend);
}
