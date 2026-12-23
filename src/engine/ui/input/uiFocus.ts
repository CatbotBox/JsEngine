import {NULL_ENTITY, Resource} from "../../core";
import type {Entity} from "../../core";

export const KEYBOARD_FOCUS = true;
export const POINTER_FOCUS = false;

export class UiFocus extends Resource {
    private _focused: Entity = NULL_ENTITY;
    private _focusVisible = false;
    private _trap: Entity = NULL_ENTITY;
    private _awaited: Entity = NULL_ENTITY;

    public get focused(): Entity {
        return this._focused;
    }

    public get focusVisible(): boolean {
        return this._focusVisible;
    }

    public get trap(): Entity {
        return this._trap;
    }

    public get awaited(): Entity {
        return this._awaited;
    }

    public focusWhenShown(entity: Entity): void {
        this._awaited = entity;
    }

    public focus(entity: Entity, focusVisible: boolean = KEYBOARD_FOCUS): void {
        this._awaited = NULL_ENTITY;
        this._focused = entity;
        this._focusVisible = entity !== NULL_ENTITY && focusVisible;
    }

    public blur(): void {
        this._focused = NULL_ENTITY;
        this._focusVisible = false;
    }

    public trapWithin(entity: Entity): void {
        this._trap = entity;
    }
}
