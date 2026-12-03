import {Component, NULL_ENTITY} from "../../core";
import type {Entity} from "../../core";
import type {UiTreeRowBadge} from "./uiTreeRowBadge";
import type {UiTreeKey} from "./uiTreeView";

export class UiTreeViewRow extends Component {
    public view: Entity = NULL_ENTITY;
    public key: UiTreeKey | undefined = undefined;
    public depth = 0;
    public hasChildren = false;
    public expanded = false;
    public badge: UiTreeRowBadge | undefined = undefined;
}
