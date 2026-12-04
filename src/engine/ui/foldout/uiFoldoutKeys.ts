import {NULL_ENTITY} from "../../core";
import type {Entity, World} from "../../core";
import type {KeyDownEvent} from "../../input/inputEvent";
import {Key} from "../../input/key";
import {CLOSED_FOLDOUT, OPEN_FOLDOUT, setUiFoldoutOpen} from "./uiFoldoutOpening";
import {foldoutOfHeader} from "./uiFoldoutPart";
import {acceptsUiInput} from "../input/uiInputTarget";
import type {UiKeyHandler} from "../input/uiKeyHandlers";

const NOT_CONSUMED = false;
const NO_POSITION = 0;

function openingFor(key: Key): boolean | undefined {
    if (key === Key.Right) return OPEN_FOLDOUT;
    if (key === Key.Left) return CLOSED_FOLDOUT;
    return undefined;
}

export class UiFoldoutKeys implements UiKeyHandler {
    public constructor(private readonly _world: World) {
    }

    public keyDown(event: KeyDownEvent, focused: Entity): boolean {
        if (event.ctrl || event.alt || event.shift || event.meta) return NOT_CONSUMED;
        const open = openingFor(event.key);
        if (open === undefined || !acceptsUiInput(this._world.entityManager, focused)) return NOT_CONSUMED;
        const foldout = foldoutOfHeader(this._world, focused);
        if (foldout === NULL_ENTITY) return NOT_CONSUMED;
        return setUiFoldoutOpen(this._world, foldout, open, focused, NO_POSITION, NO_POSITION);
    }
}
