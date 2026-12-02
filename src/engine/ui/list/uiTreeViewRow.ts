import {Component, NULL_ENTITY} from "../../core";
import type {Entity} from "../../core";
import type {UiTreeKey} from "./uiTreeView";

export class UiTreeViewRow extends Component {
    public view: Entity = NULL_ENTITY;
    public key: UiTreeKey | undefined = undefined;
    public depth = 0;
    public hasChildren = false;
    public expanded = false;
}
