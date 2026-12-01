import {NULL_ENTITY, Resource} from "@jsengine/engine/core";
import type {Entity, World} from "@jsengine/engine/core";
import type {Int} from "@jsengine/engine/scene";
import type {ModelCatalog} from "./modelCatalog";

const FIRST_PRESET = 0;
export const NO_SHOWCASE_LIGHT = -1;

export class Demo3dState extends Resource {
    public lightsOn = true;
    public lampOn = true;
    public renderPacingIndex: Int = FIRST_PRESET;
    public showcaseLightIndex: Int = NO_SHOWCASE_LIGHT;
}

export class Demo3dSession extends Resource {
    public selectionPrimed = false;
    public showcaseLight: Entity = NULL_ENTITY;

    public constructor(public readonly catalog: ModelCatalog) {
        super();
    }
}

export function stateOf(world: World): Demo3dState {
    return world.resources.get(Demo3dState);
}

export function sessionOf(world: World): Demo3dSession {
    return world.resources.get(Demo3dSession);
}
