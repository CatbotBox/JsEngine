import {Resource} from "../../core";
import type {Entity} from "../../core";
import type {UiDropZone} from "../tree/hierarchyDrop";
import type {UiDragDrop} from "./uiDragDrop";

export interface UiDropValidator {
    acceptsDrop(target: Entity, index: number, zone: UiDropZone, session: Readonly<UiDragDrop>): boolean;
    dragStarted?(session: Readonly<UiDragDrop>): void;
}

export class UiDropValidators extends Resource {
    private _validators: readonly UiDropValidator[] = [];

    public get validators(): readonly UiDropValidator[] {
        return this._validators;
    }

    public add(validator: UiDropValidator): void {
        this._validators = [...this._validators, validator];
    }

    public remove(validator: UiDropValidator): void {
        this._validators = this._validators.filter(existing => existing !== validator);
    }

    public acceptsDrop(target: Entity, index: number, zone: UiDropZone, session: Readonly<UiDragDrop>): boolean {
        const validators = this._validators;
        for (let i = 0; i < validators.length; i++) {
            if (!validators[i].acceptsDrop(target, index, zone, session)) return false;
        }
        return true;
    }

    public dragStarted(session: Readonly<UiDragDrop>): void {
        const validators = this._validators;
        for (let i = 0; i < validators.length; i++) validators[i].dragStarted?.(session);
    }
}
