import {Component, NULL_ENTITY} from "../../core";
import type {Entity} from "../../core";

export const NO_HIDDEN_BODY: readonly Entity[] = [];

export class UiFoldoutState extends Component {
    public header: Entity = NULL_ENTITY;
    public title: Entity = NULL_ENTITY;
    public hiddenBody: readonly Entity[] = NO_HIDDEN_BODY;
}
