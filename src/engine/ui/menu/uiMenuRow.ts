import {Component, NULL_ENTITY} from "../../core";
import type {Entity} from "../../core";
import {NO_ROW_INDEX} from "../list/uiRowIndex";

export class UiMenuRow extends Component {
    public menu: Entity = NULL_ENTITY;
    public index = NO_ROW_INDEX;
}
