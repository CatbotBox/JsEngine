import type {World} from "../../core";
import {UI_DRAG_PHASES, UiDragDrop} from "./uiDragDrop";
import {UiEvents} from "./uiEvents";

export function cancelUiDrag(world: World, x: number, y: number): void {
    const resources = world.resources;
    const session = resources.getOrCreate(UiDragDrop);
    const announces = session.phase === UI_DRAG_PHASES.dragging && world.entityManager.exists(session.source);
    if (announces) resources.getOrCreate(UiEvents).emit("dragCancel", session.source, session.source, x, y);
    session.phase = UI_DRAG_PHASES.idle;
}
