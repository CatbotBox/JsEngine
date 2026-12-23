import {UI_NODE_TYPE_NAMES} from "../ui/node/uiNodeTypeNames";
import type {RenderPassKind} from "./renderPasses";

const UI_WORLD_VIEW_TYPE_NAME = "UiWorldView";
const UI_LINES_TYPE_NAME = "UiLines";
const UI_CURVE_GRAPH_TYPE_NAME = "UiCurveGraph";
const UI_TOGGLE_TYPE_NAME = "UiToggle";

export type RequiredTypeAlternatives = readonly string[];

export const RENDER_PASS_REQUIRED_TYPES: Readonly<Record<RenderPassKind, readonly RequiredTypeAlternatives[]>> = {
    meshes: [["RenderMesh"]],
    sprites: [["Sprite"]],
    worldText: [["TextSprite"]],
    ui: [UI_NODE_TYPE_NAMES],
    worldViews: [[UI_WORLD_VIEW_TYPE_NAME]],
    uiLines: [[UI_LINES_TYPE_NAME, UI_CURVE_GRAPH_TYPE_NAME]],
    uiToggles: [[UI_TOGGLE_TYPE_NAME]],
};
