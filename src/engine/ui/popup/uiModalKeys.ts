import {NULL_ENTITY} from "../../core";
import type {Entity, World} from "../../core";
import type {KeyDownEvent} from "../../input/inputEvent";
import {isPlainEscape} from "../input/uiEscape";
import {EMITS_CANCEL} from "./uiHierarchyClose";
import type {UiKeyHandler} from "../input/uiKeyHandlers";
import {UiModal} from "./uiModal";
import {closeUiModal} from "./uiModalClose";
import type {UiModalStack} from "./uiModalStack";
import {isWithinEntity} from "./uiPopupScope";

const CONSUMED = true;
const NOT_CONSUMED = false;

export class UiModalKeys implements UiKeyHandler {
    public constructor(private readonly _world: World, private readonly _stack: UiModalStack) {
    }

    public ownerOf(): Entity {
        return this._stack.topmost;
    }

    public keyDown(event: KeyDownEvent, focused: Entity): boolean {
        if (!isPlainEscape(event)) return NOT_CONSUMED;
        const topmost = this._stack.topmost;
        if (topmost === NULL_ENTITY) return NOT_CONSUMED;
        if (focused !== NULL_ENTITY && !isWithinEntity(this._world, focused, topmost)) return NOT_CONSUMED;
        const modal = this._world.entityManager.getComponent<UiModal>(topmost, UiModal);
        if (modal === undefined || !modal.dismissOnEscape || modal.closing) return NOT_CONSUMED;
        closeUiModal(this._world, topmost, EMITS_CANCEL);
        return CONSUMED;
    }
}
