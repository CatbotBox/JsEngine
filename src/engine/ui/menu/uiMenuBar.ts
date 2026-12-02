import type {UiMenuItem} from "./uiMenuItem";
import {UiMenuBarState} from "./uiMenuBarState";
import {UiNodeComponent} from "../node/uiNodeComponent";
import {UiRect} from "../node/uiRect";
import {UiState} from "../node/uiState";

export interface UiMenuBarMenu {
    readonly label: string;
    readonly items: readonly UiMenuItem[];
}

export const NO_MENU_BAR_MENUS: readonly UiMenuBarMenu[] = [];

export class UiMenuBar extends UiNodeComponent {
    static override readonly requires = [UiRect, UiState, UiMenuBarState];

    public menus: readonly UiMenuBarMenu[] = NO_MENU_BAR_MENUS;
}
