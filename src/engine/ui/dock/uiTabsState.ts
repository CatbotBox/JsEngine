import {Component, NULL_ENTITY} from "../../core";
import type {Entity} from "../../core";
import {NO_ROW_INDEX} from "../list/uiRowIndex";

export const NO_TAB_TITLES: readonly Entity[] = [];
export const NOT_DRAGGABLE = "";

export class UiTabsState extends Component {
    public strip: Entity = NULL_ENTITY;
    public titles: readonly Entity[] = NO_TAB_TITLES;
    public dragKind = NOT_DRAGGABLE;
    public revealed = NO_ROW_INDEX;
}
