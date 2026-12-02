import {Resource} from "../../core";
import type {Entity} from "../../core";

export interface UiPopupChainHook {
    closeBelow(popup: Entity, emitsCancel: boolean): void;
    holdsPress(origin: Entity, popup: Entity): boolean;
}

export class UiPopupHooks extends Resource {
    public chains: UiPopupChainHook | undefined;
}
