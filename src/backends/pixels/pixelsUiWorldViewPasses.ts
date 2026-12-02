import type {RenderPassCtor} from "../../engine/rendering/renderPasses";
import {UiWorldViewPixelPassSystem} from "./uiWorldViewPixelPassSystem";

export const PIXELS_UI_WORLD_VIEW_PASSES: readonly RenderPassCtor[] = [UiWorldViewPixelPassSystem];
