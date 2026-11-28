import {NULL_ENTITY} from "../core";
import type {Entity, World} from "../core";
import type {KeyDownEvent} from "../input/inputEvent";
import {Key} from "../input/key";
import type {UiKeyHandler} from "./uiKeyHandlers";
import {UiPopup} from "./uiPopup";
import {closeUiPopup, EMITS_CANCEL} from "./uiPopupClose";
import {popupContaining} from "./uiPopupScope";

const CONSUMED = true;
const NOT_CONSUMED = false;

function isPlainEscape(event: KeyDownEvent): boolean {
    return event.key === Key.Escape && !event.ctrl && !event.alt && !event.shift && !event.meta;
}

export class UiPopupKeys implements UiKeyHandler {
    public constructor(private readonly _world: World) {
    }

    public keyDown(event: KeyDownEvent, focused: Entity): boolean {
        if (!isPlainEscape(event)) return NOT_CONSUMED;
        const popupEntity = popupContaining(this._world, focused);
        if (popupEntity === NULL_ENTITY) return NOT_CONSUMED;
        const popup = this._world.entityManager.getComponent<UiPopup>(popupEntity, UiPopup)!;
        if (!popup.dismissOnEscape || popup.closing) return NOT_CONSUMED;
        closeUiPopup(this._world, popupEntity, EMITS_CANCEL);
        return CONSUMED;
    }
}
