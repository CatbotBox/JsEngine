import {NULL_ENTITY, Resource} from "../core";
import type {Entity} from "../core";

export const KEYBOARD_FOCUS = true;
export const POINTER_FOCUS = false;

export class UiFocus extends Resource {
    private _focused: Entity = NULL_ENTITY;
    private _focusVisible = false;

    public get focused(): Entity {
        return this._focused;
    }

    public get focusVisible(): boolean {
        return this._focusVisible;
    }

    public focus(entity: Entity, focusVisible: boolean = KEYBOARD_FOCUS): void {
        this._focused = entity;
        this._focusVisible = entity !== NULL_ENTITY && focusVisible;
    }

    public blur(): void {
        this._focused = NULL_ENTITY;
        this._focusVisible = false;
    }
}
