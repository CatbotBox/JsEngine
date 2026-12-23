import {Component, NULL_ENTITY} from "../../core";
import type {Entity} from "../../core";
import {TextColor} from "../../rendering/textColor";
import {NO_ROW_INDEX} from "./uiRowIndex";

export class UiListRow extends Component {
    public list: Entity = NULL_ENTITY;
    public index = NO_ROW_INDEX;
    public selected = false;
    public cursor = false;
    public listFocused = false;
    public foreground: TextColor = TextColor.DEFAULT;
}
