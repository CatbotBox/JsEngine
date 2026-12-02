import type {World} from "../../core";
import type {KeyDownEvent} from "../../input/inputEvent";
import {dragSessionOf, UI_DRAG_PHASES} from "./uiDragDrop";
import {cancelUiDrag} from "./uiDragDropCancel";
import {isPlainEscape} from "./uiEscape";
import type {UiKeyHandler} from "./uiKeyHandlers";

const CONSUMED = true;
const NOT_CONSUMED = false;
const NO_POSITION = 0;

export class UiDragDropKeys implements UiKeyHandler {
    public constructor(private readonly _world: World) {
    }

    public keyDown(event: KeyDownEvent): boolean {
        if (!isPlainEscape(event) || dragSessionOf(this._world).phase !== UI_DRAG_PHASES.dragging) return NOT_CONSUMED;
        cancelUiDrag(this._world, NO_POSITION, NO_POSITION);
        return CONSUMED;
    }
}
