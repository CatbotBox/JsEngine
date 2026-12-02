import {NULL_ENTITY, Resource} from "../../core";
import type {Entity, World} from "../../core";
import {UI_DROP_ZONES} from "../tree/hierarchyDrop";
import type {UiDropZone} from "../tree/hierarchyDrop";
import {NO_ROW_INDEX} from "../list/uiRowIndex";

export type UiDragPhase = "idle" | "pending" | "dragging";

export const UI_DRAG_PHASES: Readonly<Record<UiDragPhase, UiDragPhase>> = {idle: "idle", pending: "pending", dragging: "dragging"};

export class UiDragDrop extends Resource {
    public phase: UiDragPhase = UI_DRAG_PHASES.idle;
    public source: Entity = NULL_ENTITY;
    public kind = "";
    public data = "";
    public sourceIndex = NO_ROW_INDEX;
    public startX = 0;
    public startY = 0;
    public pointerX = 0;
    public pointerY = 0;
    public target: Entity = NULL_ENTITY;
    public targetIndex = NO_ROW_INDEX;
    public zone: UiDropZone = UI_DROP_ZONES.onto;
    public accepted = false;
}

export function dragSessionOf(world: World): Readonly<UiDragDrop> {
    return world.resources.getOrCreate(UiDragDrop);
}
