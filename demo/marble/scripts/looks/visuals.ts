import {commandBufferOf} from "@jsengine/engine/core";
import type {Component, Entity, World} from "@jsengine/engine/core";
import {HALF} from "@jsengine/engine/math";
import {activeRenderBackend, Color} from "@jsengine/engine/rendering";
import {RenderMesh} from "@jsengine/engine/rendering/3d";
import type {Mesh} from "@jsengine/engine/rendering/3d";
import {ActiveScene, SceneInstance} from "@jsengine/engine/scene";
import {LocalPosition, LocalRotation, LocalScale, LocalToWorld} from "@jsengine/engine/translation";
import {boardMeshesShown} from "../board/boardMeshSystem";
import {levelSetOf} from "../levelSets";
import {MarbleConfig, MarbleState} from "../../generated/resources";
import {Decoration} from "./lookComponents";
import {UNIT} from "./partAssembler";
import type {Point} from "./partAssembler";

const NO_TURN_RAD = 0;
export const CASTS_SHADOWS = true;
export const CASTS_NO_SHADOWS = false;

export interface Visual {
    readonly mesh: Mesh | undefined;
    readonly at: Point;
    readonly turnRad?: number;
    readonly scale?: Point;
    readonly color?: Color;
    readonly castsShadows?: boolean;
    readonly part?: Component;
}

export function richLooksShown(world: World): boolean {
    return boardMeshesShown(activeRenderBackend(world));
}

export function floorColorOf(world: World): Color {
    const config = world.resources.get(MarbleConfig);
    return config.levelSets[levelSetOf(config, world.resources.get(MarbleState).levelIndex)]?.palette.floorColor ?? config.shadow.surfaceColor;
}

export function spawnVisual(world: World, name: string, {mesh, at, turnRad = NO_TURN_RAD, scale = UNIT, color = Color.WHITE, castsShadows = CASTS_NO_SHADOWS, part}: Visual): Entity {
    const renderMesh = new RenderMesh(mesh, color);
    renderMesh.castsShadows = castsShadows;
    const components: Component[] = [new LocalPosition(...at), new LocalRotation(0, Math.sin(turnRad * HALF), 0, Math.cos(turnRad * HALF)), new LocalScale(...scale), new LocalToWorld(), renderMesh, Object.assign(new Decoration(), {isHeld: true})];
    const scene = world.resources.tryGet(ActiveScene);
    if (scene !== undefined) components.push(new SceneInstance(scene.sceneId, scene.path));
    if (part !== undefined) components.push(part);
    return commandBufferOf(world).createEntity(name, components);
}
