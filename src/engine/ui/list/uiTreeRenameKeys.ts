import {NULL_ENTITY} from "../../core";
import type {Entity, World} from "../../core";
import type {KeyDownEvent} from "../../input/inputEvent";
import {Key} from "../../input/key";
import {isPlainEscape} from "../input/uiEscape";
import {UiEvents} from "../input/uiEvents";
import {acceptsUiInput} from "../input/uiInputTarget";
import type {UiKeyHandler} from "../input/uiKeyHandlers";
import {UiListSelection} from "./uiListSelection";
import {treeRowAt} from "./uiTreeNodes";
import {UiTreeRename} from "./uiTreeRename";
import {beginTreeRename} from "./uiTreeRenaming";
import {UiTreeView} from "./uiTreeView";

const CONSUMED = true;
const NOT_CONSUMED = false;
const NO_POSITION = 0;

function isPlainF2(event: KeyDownEvent): boolean {
    return event.key === Key.F2 && !event.ctrl && !event.alt && !event.shift && !event.meta;
}

export class UiTreeRenameKeys implements UiKeyHandler {
    public constructor(private readonly _world: World) {
    }

    public ownerOf(focused: Entity): Entity {
        return focused;
    }

    public keyDown(event: KeyDownEvent, focused: Entity): boolean {
        if (focused === NULL_ENTITY || !this._world.entityManager.exists(focused)) return NOT_CONSUMED;
        if (isPlainEscape(event)) return this.cancelRename(focused);
        return isPlainF2(event) ? this.renameCursorRow(focused) : NOT_CONSUMED;
    }

    private cancelRename(focused: Entity): boolean {
        if (!this._world.entityManager.hasComponent(focused, UiTreeRename)) return NOT_CONSUMED;
        this._world.resources.getOrCreate(UiEvents).emit("cancel", focused, focused, NO_POSITION, NO_POSITION);
        return CONSUMED;
    }

    private renameCursorRow(focused: Entity): boolean {
        const entityManager = this._world.entityManager;
        const renamable = entityManager.getComponent<UiTreeView>(focused, UiTreeView)?.renamable === true;
        const selection = renamable && acceptsUiInput(entityManager, focused) ? entityManager.getComponent<UiListSelection>(focused, UiListSelection) : undefined;
        const row = selection === undefined ? undefined : treeRowAt(this._world, focused, selection.cursor);
        return row !== undefined && beginTreeRename(this._world, focused, row.key);
    }
}
