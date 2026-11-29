import {Component, NULL_ENTITY} from "../core";
import type {Entity} from "../core";
import {NO_MENU_ITEMS} from "./uiMenuItem";
import type {UiMenuItem} from "./uiMenuItem";
import {NO_ROW_INDEX} from "./uiRowIndex";
import {NO_TYPED_PREFIX} from "./uiTypeAhead";

export const NO_MENU_ROWS: readonly Entity[] = [];

export class UiMenuState extends Component {
    public rows: readonly Entity[] = NO_MENU_ROWS;
    public builtItems: readonly UiMenuItem[] = NO_MENU_ITEMS;
    public highlighted = NO_ROW_INDEX;
    public submenu: Entity = NULL_ENTITY;
    public submenuRows: readonly Entity[] = NO_MENU_ROWS;
    public submenuRow = NO_ROW_INDEX;
    public submenuPending = false;
    public opening = true;
    public takesFocus = true;
    public returnFocus: Entity = NULL_ENTITY;
    public typedPrefix = NO_TYPED_PREFIX;
    public typedAtMs = 0;
}
