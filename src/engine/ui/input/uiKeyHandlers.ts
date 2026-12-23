import {NULL_ENTITY, Resource} from "../../core";
import type {Entity, World} from "../../core";
import type {Input} from "../../input/input";
import type {InputEvent, KeyDownEvent} from "../../input/inputEvent";
import {parentEntityOf} from "../../scene/sceneHierarchy";

export interface UiKeyHandler {
    keyDown(event: KeyDownEvent, focused: Entity): boolean;
    typed?(text: string, focused: Entity): boolean;
    ownerOf?(focused: Entity): Entity;
    reportsChangesOf?(field: Entity): boolean;
}

export interface UiKeyboardTaker {
    take(event: InputEvent, input: Input): boolean;
}

const NOT_HOLDING_FOCUS = -1;

function focusDistance(world: World, focused: Entity, owner: Entity): number {
    if (owner === NULL_ENTITY) return NOT_HOLDING_FOCUS;
    let distance = 0;
    for (let node: Entity | undefined = focused; node !== undefined; node = parentEntityOf(world, node)) {
        if (node === owner) return distance;
        distance++;
    }
    return NOT_HOLDING_FOCUS;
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
    private _keyboardTaker: UiKeyboardTaker | undefined;

    public get handlers(): readonly UiKeyHandler[] {
        return this._handlers;
    }

    public get afterTextField(): readonly UiKeyHandler[] {
        return this._afterTextField;
    }

    public get keyboardTaker(): UiKeyboardTaker | undefined {
        return this._keyboardTaker;
    }

    public giveKeyboardTo(taker: UiKeyboardTaker): void {
        this._keyboardTaker = taker;
    }

    public takeKeyboardFrom(taker: UiKeyboardTaker): void {
        if (this._keyboardTaker === taker) this._keyboardTaker = undefined;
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

    public reportsChangesOf(field: Entity): boolean {
        return this._handlers.some(handler => handler.reportsChangesOf?.(field) === true);
    }

    public keyDown(event: KeyDownEvent, focused: Entity, world: World): boolean {
        return keyDownIn(this.inFocusOrder(this._handlers, focused, world), event, focused);
    }

    public keyDownAfterTextField(event: KeyDownEvent, focused: Entity, world: World): boolean {
        return keyDownIn(this.inFocusOrder(this._afterTextField, focused, world), event, focused);
    }

    public typed(text: string, focused: Entity, world: World): boolean {
        const handlers = this.inFocusOrder(this._handlers, focused, world);
        for (let i = 0; i < handlers.length; i++) {
            if (handlers[i].typed?.(text, focused) === true) return true;
        }
        return false;
    }

    private inFocusOrder(handlers: readonly UiKeyHandler[], focused: Entity, world: World): readonly UiKeyHandler[] {
        if (focused === NULL_ENTITY || !world.entityManager.exists(focused)) return handlers;
        const distances = handlers.map(handler => focusDistance(world, focused, handler.ownerOf?.(focused) ?? NULL_ENTITY));
        const slots = handlers.map((_, slot) => slot).filter(slot => distances[slot] !== NOT_HOLDING_FOCUS);
        const deepestFirst = [...slots].sort((a, b) => distances[a] - distances[b]);
        const ordered = [...handlers];
        slots.forEach((slot, rank) => ordered[slot] = handlers[deepestFirst[rank]]);
        return ordered;
    }
}
