import {NULL_ENTITY, Resource} from "@jsengine/engine/core";
import type {Entity, World} from "@jsengine/engine/core";

export class TanksSettingsMenuState extends Resource {
    public open = false;
    public returnPanel: Entity = NULL_ENTITY;
}

export function openTanksSettings(world: World, returnPanel: Entity): void {
    const state = world.resources.getOrCreate(TanksSettingsMenuState);
    state.open = true;
    state.returnPanel = returnPanel;
}

export function tanksSettingsOpen(world: World): boolean {
    return world.resources.tryGet(TanksSettingsMenuState)?.open === true;
}
