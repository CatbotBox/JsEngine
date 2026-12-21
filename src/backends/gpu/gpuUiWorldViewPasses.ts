import type {RenderPassCtor} from "../../engine/rendering/renderPasses";
import {UiWorldViewGpuPassSystem} from "./uiWorldViewGpuPassSystem";

export const GPU_UI_WORLD_VIEW_PASSES: readonly RenderPassCtor[] = [UiWorldViewGpuPassSystem];
