import type {RenderPassCtor} from "../../engine/rendering/renderPasses";
import {UiCheckboxSystem} from "../../engine/ui/checkbox/uiCheckboxSystem";

export const PIXELS_UI_TOGGLE_PASSES: readonly RenderPassCtor[] = [UiCheckboxSystem];
