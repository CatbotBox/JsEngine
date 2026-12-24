import {UI_NODE_TYPE_NAMES} from "../ui/node/uiNodeTypeNames";
import type {RenderPassKind} from "./renderPasses";

const UI_WORLD_VIEW_TYPE_NAME = "UiWorldView";
const UI_LINES_TYPE_NAME = "UiLines";
const UI_CURVE_GRAPH_TYPE_NAME = "UiCurveGraph";
const UI_TOGGLE_TYPE_NAME = "UiToggle";

const PARTICLE_MESH_LIST_NAME = "PARTICLE_MESH_SYSTEMS";
const PARTICLE_SPRITE_LIST_NAME = "PARTICLE_SPRITE_SYSTEMS";
const TILE_MAP_TYPE_NAME = "TileMap";

export type RequiredTypeAlternatives = readonly string[];

export const RENDER_PASS_REQUIRED_TYPES: Readonly<Record<RenderPassKind, readonly RequiredTypeAlternatives[]>> = {
    meshes: [["RenderMesh", PARTICLE_MESH_LIST_NAME]],
    sprites: [["Sprite", PARTICLE_SPRITE_LIST_NAME, TILE_MAP_TYPE_NAME]],
    worldText: [["TextSprite"]],
    ui: [UI_NODE_TYPE_NAMES],
    worldViews: [[UI_WORLD_VIEW_TYPE_NAME]],
    uiLines: [[UI_LINES_TYPE_NAME, UI_CURVE_GRAPH_TYPE_NAME]],
    uiToggles: [[UI_TOGGLE_TYPE_NAME]],
};
