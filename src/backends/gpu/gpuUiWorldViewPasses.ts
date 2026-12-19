import type {RenderPassCtor} from "../../engine/rendering/renderPasses";
import {UiGpuPassSystem} from "./ui/uiGpuPassSystem";
import {UiWorldViewGpuPassSystem} from "./uiWorldViewGpuPassSystem";

export const GPU_UI_WORLD_VIEW_PASSES: readonly RenderPassCtor[] = [UiGpuPassSystem, UiWorldViewGpuPassSystem];
