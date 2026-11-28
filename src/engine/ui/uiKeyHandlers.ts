import {Resource} from "../core";
import type {Entity} from "../core";
import type {KeyDownEvent} from "../input/inputEvent";

export interface UiKeyHandler {
    keyDown(event: KeyDownEvent, focused: Entity): boolean;
    typed?(text: string, focused: Entity): boolean;
}

function keyDownIn(handlers: readonly UiKeyHandler[], event: KeyDownEvent, focused: Entity): boolean {
    for (let i = 0; i < handlers.length; i++) {
        if (handlers[i].keyDown(event, focused)) return true;
    }
    return false;
}

export class UiKeyHandlers extends Resource {
    private _handlers: readonly UiKeyHandler[] = [];
    private _afterTextField: readonly UiKeyHandler[] = [];

    public get handlers(): readonly UiKeyHandler[] {
        return this._handlers;
    }

    public get afterTextField(): readonly UiKeyHandler[] {
        return this._afterTextField;
    }

    public add(handler: UiKeyHandler): void {
        this._handlers = [...this._handlers, handler];
    }

    public addAfterTextField(handler: UiKeyHandler): void {
        this._afterTextField = [...this._afterTextField, handler];
    }

    public remove(handler: UiKeyHandler): void {
        this._handlers = this._handlers.filter(existing => existing !== handler);
        this._afterTextField = this._afterTextField.filter(existing => existing !== handler);
    }

    public keyDown(event: KeyDownEvent, focused: Entity): boolean {
        return keyDownIn(this._handlers, event, focused);
    }

    public keyDownAfterTextField(event: KeyDownEvent, focused: Entity): boolean {
        return keyDownIn(this._afterTextField, event, focused);
    }

    public typed(text: string, focused: Entity): boolean {
        const handlers = this._handlers;
        for (let i = 0; i < handlers.length; i++) {
            if (handlers[i].typed?.(text, focused) === true) return true;
        }
        return false;
    }
}
