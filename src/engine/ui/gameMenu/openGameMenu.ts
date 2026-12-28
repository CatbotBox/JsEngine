import {Component, NULL_ENTITY} from "../../core";
import type {Entity} from "../../core";

export class OpenGameMenu extends Component {
    public covered: Entity = NULL_ENTITY;
    public returnFocus: Entity = NULL_ENTITY;
}
