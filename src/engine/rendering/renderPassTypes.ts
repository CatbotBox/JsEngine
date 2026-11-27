import {UI_NODE_TYPE_NAMES} from "../ui/uiNodeTypeNames";
import type {RenderPassKind} from "./renderPasses";

export type RequiredTypeAlternatives = readonly string[];

export const RENDER_PASS_REQUIRED_TYPES: Readonly<Record<RenderPassKind, readonly RequiredTypeAlternatives[]>> = {
    meshes: [["RenderMesh"]],
    sprites: [["Sprite"]],
    hudSprites: [["HudElement"], ["Sprite"]],
    hudText: [["HudElement"], ["TextSprite"]],
    worldText: [["TextSprite"]],
    ui: [UI_NODE_TYPE_NAMES],
};
