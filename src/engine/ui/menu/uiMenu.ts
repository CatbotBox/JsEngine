import {NULL_ENTITY} from "../../core";
import type {Entity} from "../../core";
import {NO_MENU_ITEMS} from "./uiMenuItem";
import type {UiMenuItem} from "./uiMenuItem";
import {UiMenuState} from "./uiMenuState";
import {UiNodeComponent} from "../node/uiNodeComponent";
import {UiPopup} from "../popup/uiPopup";

export class UiMenu extends UiNodeComponent {
    static override readonly requires = [UiPopup, UiMenuState];

    public owner: Entity = NULL_ENTITY;
    public items: readonly UiMenuItem[] = NO_MENU_ITEMS;
}
