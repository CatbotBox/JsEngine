import type {Entity, World} from "../../core";
import {UiEvents} from "../input/uiEvents";
import {UiFoldout} from "./uiFoldout";

export const OPEN_FOLDOUT = true;
export const CLOSED_FOLDOUT = false;

export function setUiFoldoutOpen(world: World, entity: Entity, open: boolean, origin: Entity, x: number, y: number): boolean {
    const foldout = world.entityManager.getComponent<UiFoldout>(entity, UiFoldout);
    if (foldout === undefined || foldout.open === open) return false;
    foldout.open = open;
    world.resources.getOrCreate(UiEvents).emit("change", entity, origin, x, y);
    return true;
}
