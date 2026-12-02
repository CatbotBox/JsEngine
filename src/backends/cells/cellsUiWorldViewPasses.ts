import type {RenderPassCtor} from "../../engine/rendering/renderPasses";
import {UiWorldViewCellPassSystem} from "./uiWorldViewCellPassSystem";

export const CELLS_UI_WORLD_VIEW_PASSES: readonly RenderPassCtor[] = [UiWorldViewCellPassSystem];
