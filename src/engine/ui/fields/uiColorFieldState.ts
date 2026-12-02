import {Component, NULL_ENTITY} from "../../core";
import type {Entity} from "../../core";

export const NO_PICKER_ENTITIES: readonly Entity[] = [];

export class UiColorFieldState extends Component {
    public popup: Entity = NULL_ENTITY;
    public opening = false;
    public spawned: readonly Entity[] = NO_PICKER_ENTITIES;
}
