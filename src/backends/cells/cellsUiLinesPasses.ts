import type {RenderPassCtor} from "../../engine/rendering/renderPasses";
import {UiLinesCellPassSystem} from "./uiLinesCellPassSystem";

export const CELLS_UI_LINES_PASSES: readonly RenderPassCtor[] = [UiLinesCellPassSystem];
