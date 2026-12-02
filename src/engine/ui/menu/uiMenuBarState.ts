import {Component, NULL_ENTITY} from "../../core";
import type {Entity} from "../../core";
import {NO_MENU_ROWS} from "./uiMenuState";
import {NO_ROW_INDEX} from "../list/uiRowIndex";

export const NO_MENU_BAR_TITLES: readonly Entity[] = [];
export const NO_MENU_BAR_LABELS: readonly string[] = [];

export class UiMenuBarState extends Component {
    public titles: readonly Entity[] = NO_MENU_BAR_TITLES;
    public labels: readonly string[] = NO_MENU_BAR_LABELS;
    public open = NO_ROW_INDEX;
    public menu: Entity = NULL_ENTITY;
    public menuRows: readonly Entity[] = NO_MENU_ROWS;
    public menuPending = false;
    public returnFocus: Entity = NULL_ENTITY;
}
