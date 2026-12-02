import type {RenderPassCtor} from "../../engine/rendering/renderPasses";
import {CELLS_SPRITE_PASSES} from "./2d/cellsSpritePasses";
import {CELLS_WORLD_TEXT_PASSES} from "./2d/cellsWorldTextPasses";
import {SpriteCellPassSystem} from "./2d/spriteCellPassSystem";
import {TextSpriteCellPassSystem} from "./2d/textSpriteCellPassSystem";
import {CELLS_MESH_PASSES} from "./3d/cellsMeshPasses";
import {MeshCellPassSystem} from "./3d/meshCellPassSystem";
import {CELLS_UI_PASSES} from "./cellsUiPasses";
import {CELLS_UI_LINES_PASSES} from "./cellsUiLinesPasses";
import {CELLS_UI_WORLD_VIEW_PASSES} from "./cellsUiWorldViewPasses";
import {UiCellPassSystem} from "./uiCellPassSystem";
import {UiLinesCellPassSystem} from "./uiLinesCellPassSystem";
import {UiWorldViewCellPassSystem} from "./uiWorldViewCellPassSystem";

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
