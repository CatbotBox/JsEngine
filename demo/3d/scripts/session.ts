import {NULL_ENTITY, Resource} from "@jsengine/engine/core";
import type {Entity, World} from "@jsengine/engine/core";
import {Demo3dState} from "../generated/resources";
import type {ModelCatalog} from "./modelCatalog";

export const NO_SHOWCASE_LIGHT = -1;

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
