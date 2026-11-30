import type {UiMenuItem} from "./uiMenuItem";
import {UiMenuBarState} from "./uiMenuBarState";
import {UiNodeComponent} from "./uiNodeComponent";
import {UiRect} from "./uiRect";
import {UiState} from "./uiState";

export interface UiMenuBarMenu {
    readonly label: string;
    readonly items: readonly UiMenuItem[];
}

export const NO_MENU_BAR_MENUS: readonly UiMenuBarMenu[] = [];

export class UiMenuBar extends UiNodeComponent {
    static override readonly requires = [UiRect, UiState, UiMenuBarState];

    public menus: readonly UiMenuBarMenu[] = NO_MENU_BAR_MENUS;
}
