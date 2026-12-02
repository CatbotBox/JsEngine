import {Component, NULL_ENTITY} from "../../core";
import type {Entity} from "../../core";
import {NO_ROW_INDEX} from "../list/uiRowIndex";

export class UiSplitHandle extends Component {
    public split: Entity = NULL_ENTITY;
    public gap = NO_ROW_INDEX;
}
