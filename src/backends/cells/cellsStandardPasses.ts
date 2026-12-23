import type {RenderPassCtor} from "../../engine/rendering/renderPasses";
import {CELLS_SPRITE_PASSES, SpriteCellPassSystem} from "./2d/spriteCellPassSystem";
import {CELLS_WORLD_TEXT_PASSES, TextSpriteCellPassSystem} from "./2d/textSpriteCellPassSystem";
import {CELLS_MESH_PASSES, MeshCellPassSystem} from "./3d/meshCellPassSystem";
import {CELLS_UI_PASSES, UiCellPassSystem} from "./uiCellPassSystem";
import {CELLS_UI_LINES_PASSES, UiLinesCellPassSystem} from "./uiLinesCellPassSystem";
import {CELLS_UI_WORLD_VIEW_PASSES, UiWorldViewCellPassSystem} from "./uiWorldViewCellPassSystem";

export const CELLS_PASS_LISTS: readonly (readonly RenderPassCtor[])[] = [
    CELLS_MESH_PASSES,
    CELLS_SPRITE_PASSES,
    CELLS_WORLD_TEXT_PASSES,
    CELLS_UI_PASSES,
    CELLS_UI_WORLD_VIEW_PASSES,
    CELLS_UI_LINES_PASSES,
];

export const CELLS_STANDARD_PASSES: readonly RenderPassCtor[] = [
    MeshCellPassSystem,
    SpriteCellPassSystem,
    TextSpriteCellPassSystem,
    UiCellPassSystem,
    UiWorldViewCellPassSystem,
    UiLinesCellPassSystem,
];
