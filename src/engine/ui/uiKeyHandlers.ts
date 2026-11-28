import {Resource} from "../core";
import type {Entity} from "../core";
import type {KeyDownEvent} from "../input/inputEvent";

export interface UiKeyHandler {
    keyDown(event: KeyDownEvent, focused: Entity): boolean;
    typed?(text: string, focused: Entity): boolean;
}

export class UiKeyHandlers extends Resource {
    private _handlers: readonly UiKeyHandler[] = [];

    public get handlers(): readonly UiKeyHandler[] {
        return this._handlers;
    }

    public add(handler: UiKeyHandler): void {
        this._handlers = [...this._handlers, handler];
    }

    public remove(handler: UiKeyHandler): void {
        this._handlers = this._handlers.filter(existing => existing !== handler);
    }

    public keyDown(event: KeyDownEvent, focused: Entity): boolean {
        const handlers = this._handlers;
        for (let i = 0; i < handlers.length; i++) {
            if (handlers[i].keyDown(event, focused)) return true;
        }
        return false;
    }

    public typed(text: string, focused: Entity): boolean {
        const handlers = this._handlers;
        for (let i = 0; i < handlers.length; i++) {
            if (handlers[i].typed?.(text, focused) === true) return true;
        }
        return false;
    }
}
