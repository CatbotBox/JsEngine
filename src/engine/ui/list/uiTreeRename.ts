import {Component, NULL_ENTITY} from "../../core";
import type {Entity} from "../../core";
import type {UiTreeKey} from "./uiTreeView";

export class UiTreeRename extends Component {
    public view: Entity = NULL_ENTITY;
    public key: UiTreeKey | undefined = undefined;
    public focusPending = true;
}
