import {NULL_ENTITY} from "../../core";
import type {Entity, World} from "../../core";
import type {KeyDownEvent} from "../../input/inputEvent";
import {Key} from "../../input/key";
import {UiEvents} from "../input/uiEvents";
import type {UiContextMenuEvent} from "../input/uiEvents";
import {UiInteractable} from "../input/uiInteractable";
import type {UiKeyHandler} from "../input/uiKeyHandlers";
import {UiRect} from "../node/uiRect";
import {NO_PARENT_INDEX, NOT_IN_TREE, UiTreeIndex} from "../node/uiTreeIndex";

const CONSUMED = true;
const NOT_CONSUMED = false;
const NO_POSITION = 0;

function isContextMenuKey(event: KeyDownEvent): boolean {
    if (event.ctrl || event.alt || event.meta) return false;
    return event.key === Key.ContextMenu || (event.key === Key.F10 && event.shift);
}

export function contextMenuOn(events: UiEvents, entity: Entity): UiContextMenuEvent | undefined {
    const requests = events.of("contextMenu");
    for (let i = 0; i < requests.length; i++) {
        if (requests[i].target === entity) return requests[i];
    }
    return undefined;
}

export class UiContextMenuKeys implements UiKeyHandler {
    public constructor(private readonly _world: World) {
    }

    public keyDown(event: KeyDownEvent, focused: Entity): boolean {
        if (!isContextMenuKey(event)) return NOT_CONSUMED;
        const tree = this._world.resources.tryGet(UiTreeIndex);
        const focusedNode = tree?.indexOf(focused) ?? NOT_IN_TREE;
        if (tree === undefined || focusedNode === NOT_IN_TREE) return NOT_CONSUMED;
        const target = this.clickAcceptorFrom(tree, focusedNode);
        if (target === NULL_ENTITY) return NOT_CONSUMED;
        if (event.repeat) return CONSUMED;
        const rect = this._world.entityManager.getComponent<UiRect>(focused, UiRect);
        const left = rect?.x ?? NO_POSITION, bottom = rect === undefined ? NO_POSITION : rect.y + rect.height;
        this._world.resources.getOrCreate(UiEvents).emit("contextMenu", target, focused, left, bottom);
        return CONSUMED;
    }

    private clickAcceptorFrom(tree: UiTreeIndex, focusedNode: number): Entity {
        const entityManager = this._world.entityManager;
        for (let node = focusedNode; node !== NO_PARENT_INDEX; node = tree.parentIndex[node]) {
            const entity = tree.entities[node];
            const interactable = entityManager.getComponent<UiInteractable>(entity, UiInteractable);
            if (interactable === undefined || !interactable.click) continue;
            return interactable.disabled ? NULL_ENTITY : entity;
        }
        return NULL_ENTITY;
    }
}
