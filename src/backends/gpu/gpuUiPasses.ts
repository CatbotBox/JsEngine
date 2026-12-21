import type {RenderPassCtor} from "../../engine/rendering/renderPasses";
import {UiGpuPassSystem} from "./ui/uiGpuPassSystem";

export const GPU_UI_PASSES: readonly RenderPassCtor[] = [UiGpuPassSystem];
