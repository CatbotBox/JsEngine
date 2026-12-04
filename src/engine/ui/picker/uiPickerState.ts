import {Component, NULL_ENTITY} from "../../core";
import type {Entity} from "../../core";
import type {UiPickerItem} from "./uiPicker";

export const NO_PICKER_QUERY = "";
export const NO_PICKER_ITEMS: readonly UiPickerItem[] = [];

export class UiPickerState extends Component {
    public popup: Entity = NULL_ENTITY;
    public search: Entity = NULL_ENTITY;
    public list: Entity = NULL_ENTITY;
    public empty: Entity = NULL_ENTITY;
    public opening = false;
    public query = NO_PICKER_QUERY;
    public filteredItems: readonly UiPickerItem[] = NO_PICKER_ITEMS;
}
