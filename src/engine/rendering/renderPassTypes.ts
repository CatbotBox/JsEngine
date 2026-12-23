import {UI_NODE_TYPE_NAMES} from "../ui/node/uiNodeTypeNames";
import type {RenderPassKind} from "./renderPasses";

const UI_WORLD_VIEW_TYPE_NAME = "UiWorldView";
const UI_LINES_TYPE_NAME = "UiLines";
const UI_CURVE_GRAPH_TYPE_NAME = "UiCurveGraph";
const UI_TOGGLE_TYPE_NAME = "UiToggle";

const PARTICLE_EFFECT_TYPE_NAME = "ParticleEffect";

export type RequiredTypeAlternatives = readonly string[];

export function assetHeldByResource(resourceName: string, assetKind: string): string {
    return `${resourceName}.${assetKind}`;
}

export const RENDER_PASS_REQUIRED_TYPES: Readonly<Record<RenderPassKind, readonly RequiredTypeAlternatives[]>> = {
    meshes: [["RenderMesh", assetHeldByResource(PARTICLE_EFFECT_TYPE_NAME, "mesh")]],
    sprites: [["Sprite", assetHeldByResource(PARTICLE_EFFECT_TYPE_NAME, "spriteImage"), assetHeldByResource(PARTICLE_EFFECT_TYPE_NAME, "spriteAnimation")]],
    worldText: [["TextSprite"]],
    ui: [UI_NODE_TYPE_NAMES],
    worldViews: [[UI_WORLD_VIEW_TYPE_NAME]],
    uiLines: [[UI_LINES_TYPE_NAME, UI_CURVE_GRAPH_TYPE_NAME]],
    uiToggles: [[UI_TOGGLE_TYPE_NAME]],
};
