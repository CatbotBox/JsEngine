import {Component, NULL_ENTITY} from "../../core";
import type {Entity} from "../../core";

export const NO_FILTERED_ITEMS: readonly number[] = [];

export class UiPickerList extends Component {
    public picker: Entity = NULL_ENTITY;
    public filtered: readonly number[] = NO_FILTERED_ITEMS;
}
