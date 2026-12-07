import type {RenderPassCtor} from "../../engine/rendering/renderPasses";
import {PIXELS_SPRITE_PASSES} from "./2d/pixelsSpritePasses";
import {SpritePixelPassSystem} from "./2d/spritePixelPassSystem";
import {MeshPixelPassSystem} from "./3d/meshPixelPassSystem";
import {PIXELS_MESH_PASSES} from "./3d/pixelsMeshPasses";
import {PIXELS_UI_LINES_PASSES} from "./pixelsUiLinesPasses";
import {PIXELS_UI_PASSES} from "./pixelsUiPasses";
import {PIXELS_UI_TOGGLE_PASSES} from "./pixelsUiTogglePasses";
import {PIXELS_UI_WORLD_VIEW_PASSES} from "./pixelsUiWorldViewPasses";
import {PIXELS_WORLD_TEXT_PASSES} from "./pixelsWorldTextPasses";
import {TextSpritePixelPassSystem} from "./textSpritePixelPassSystem";
import {UiCheckboxSystem} from "../../engine/ui/checkbox/uiCheckboxSystem";
import {UiLinesPixelPassSystem} from "./uiLinesPixelPassSystem";
import {UiPixelPassSystem} from "./uiPixelPassSystem";
import {UiWorldViewPixelPassSystem} from "./uiWorldViewPixelPassSystem";

export const PIXELS_PASS_LISTS: readonly (readonly RenderPassCtor[])[] = [
    PIXELS_MESH_PASSES,
    PIXELS_SPRITE_PASSES,
    PIXELS_WORLD_TEXT_PASSES,
    PIXELS_UI_PASSES,
    PIXELS_UI_WORLD_VIEW_PASSES,
    PIXELS_UI_LINES_PASSES,
    PIXELS_UI_TOGGLE_PASSES,
];

export const PIXELS_PASSES_WITHOUT_MESHES: readonly RenderPassCtor[] = [
    SpritePixelPassSystem,
    TextSpritePixelPassSystem,
    UiPixelPassSystem,
    UiWorldViewPixelPassSystem,
    UiLinesPixelPassSystem,
    UiCheckboxSystem,
];

export const PIXELS_STANDARD_PASSES: readonly RenderPassCtor[] = [
    MeshPixelPassSystem,
    SpritePixelPassSystem,
    TextSpritePixelPassSystem,
    UiPixelPassSystem,
    UiWorldViewPixelPassSystem,
    UiLinesPixelPassSystem,
    UiCheckboxSystem,
];
