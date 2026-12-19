import type {World} from "../../../engine/core";
import {LaunchParameters} from "../../../engine/project/launchParameters";

export const UI_DRAW_LAUNCH_PARAMETER = "uiDraw";
export const UI_DRAW_ON_GPU = "gpu";

export function drawsUiOnGpu(world: World): boolean {
    return world.resources.tryGet(LaunchParameters)?.get(UI_DRAW_LAUNCH_PARAMETER) === UI_DRAW_ON_GPU;
}
