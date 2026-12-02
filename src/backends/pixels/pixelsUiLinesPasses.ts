import type {RenderPassCtor} from "../../engine/rendering/renderPasses";
import {UiLinesPixelPassSystem} from "./uiLinesPixelPassSystem";

export const PIXELS_UI_LINES_PASSES: readonly RenderPassCtor[] = [UiLinesPixelPassSystem];
