import {Component, NULL_ENTITY} from "../core";
import type {Entity} from "../core";
import {NO_DROPDOWN_SELECTION} from "./uiDropdownSelection";

export const NO_TYPED_PREFIX = "";
export const NO_OPTION_ROWS: readonly Entity[] = [];

export class UiDropdownState extends Component {
    public popup: Entity = NULL_ENTITY;
    public optionRows: readonly Entity[] = NO_OPTION_ROWS;
    public opening = false;
    public highlighted = NO_DROPDOWN_SELECTION;
    public typedPrefix = NO_TYPED_PREFIX;
    public typedAtMs = 0;
}
