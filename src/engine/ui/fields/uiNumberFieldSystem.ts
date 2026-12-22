import {NULL_ENTITY, System} from "../../core";
import type {Entity} from "../../core";
import {PointerButton} from "../../input/pointerButton";
import {UiEvents} from "../input/uiEvents";
import type {UiDragEvent, UiPressEvent} from "../input/uiEvents";
import {UiFocus} from "../input/uiFocus";
import {UiInputSystemGroup} from "../input/uiInputSystemGroup";
import {acceptsUiInput} from "../input/uiInputTarget";
import {UiKeyHandlers} from "../input/uiKeyHandlers";
import {UiNumberField} from "./uiNumberField";
import {UiNumberFieldKeys} from "./uiNumberFieldKeys";
import {parsedNumber, steppedNumber} from "./uiNumberValue";
import {UiTextField} from "../textField/uiTextField";
import {UiKeyboardSystem} from "../input/uiKeyboardSystem";
import {UiTextFieldHostSystem} from "../textField/uiTextFieldHostSystem";
import {UiNumberFieldTextSystem} from "./uiNumberFieldTextSystem";
import type {SystemCtor} from "../../core/system";

export const SCRUB_THRESHOLD_UNITS = 1;
export const SCRUB_UNITS_PER_STEP = 1;

const NO_POSITION = 0;

export class UiNumberFieldSystem extends System {
    private readonly _fields = this.createEntityQuery([UiNumberField]);
    private _keys!: UiNumberFieldKeys;
    private _scrubbed: Entity = NULL_ENTITY;
    private _scrubbing = false;
    private _scrubStartX = 0;
    private _scrubStartValue = 0;

    override systemGroup() {
        return UiInputSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [UiKeyboardSystem];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [UiTextFieldHostSystem];
    }

    protected onCreate() {
        this.requireAnyForUpdate(this._fields);
        const resources = this.world.resources;
        resources.getOrCreate(UiEvents);
        resources.getOrCreate(UiFocus);
        this._keys = new UiNumberFieldKeys(this.world);
        resources.getOrCreate(UiKeyHandlers).add(this._keys);
    }

    protected override onDestroy(): void {
        this.world.resources.tryGet(UiKeyHandlers)?.remove(this._keys);
    }

    onUpdate() {
        const resources = this.world.resources;
        const events = resources.getOrCreate(UiEvents);
        const focus = resources.getOrCreate(UiFocus);
        const all = events.events;
        const count = all.length;
        for (let i = 0; i < count; i++) {
            const event = all[i];
            if (event.type === "submit") this.submit(events, event.target);
            else if (event.type === "press" && event.button === PointerButton.Left) this.armScrub(events, focus, event);
            else if (event.type === "drag" && event.button === PointerButton.Left && event.target === this._scrubbed) this.scrub(events, focus, event);
            else if (event.type === "release" && event.button === PointerButton.Left && event.target === this._scrubbed) this._scrubbed = NULL_ENTITY;
        }
    }

    private submit(events: UiEvents, entity: Entity): void {
        const field = this.inputField(entity);
        const textField = this.entityManager.getComponent<UiTextField>(entity, UiTextField);
        if (field === undefined || textField === undefined) return;
        const value = parsedNumber(textField.text, field);
        if (value === undefined || (value === field.value && !field.mixed)) return;
        field.value = value;
        field.mixed = false;
        events.emit("change", entity, entity, NO_POSITION, NO_POSITION);
    }

    private armScrub(events: UiEvents, focus: UiFocus, press: UiPressEvent): void {
        this._scrubbed = NULL_ENTITY;
        const entity = press.target;
        const field = this.inputField(entity);
        if (field === undefined || this.focusedBeforeThisFrame(events, focus, entity)) return;
        this._scrubbed = entity;
        this._scrubbing = false;
        this._scrubStartX = press.x;
        this._scrubStartValue = field.value;
    }

    private scrub(events: UiEvents, focus: UiFocus, drag: UiDragEvent): void {
        const entity = drag.target;
        const field = this.inputField(entity);
        if (field === undefined) {
            this._scrubbed = NULL_ENTITY;
            return;
        }
        const distance = drag.x - this._scrubStartX;
        if (!this._scrubbing && Math.abs(distance) < SCRUB_THRESHOLD_UNITS) return;
        if (!this._scrubbing && focus.focused === entity) focus.blur();
        this._scrubbing = true;
        const value = steppedNumber(this._scrubStartValue, Math.trunc(distance / SCRUB_UNITS_PER_STEP), field);
        if (value === field.value && !field.mixed) return;
        field.value = value;
        field.mixed = false;
        events.emit("change", entity, drag.origin, drag.x, drag.y);
    }

    private focusedBeforeThisFrame(events: UiEvents, focus: UiFocus, entity: Entity): boolean {
        if (focus.focused !== entity) return false;
        const focusEvents = events.of("focus");
        for (let i = 0; i < focusEvents.length; i++) {
            if (focusEvents[i].target === entity) return false;
        }
        return true;
    }

    private inputField(entity: Entity): UiNumberField | undefined {
        if (!acceptsUiInput(this.entityManager, entity)) return undefined;
        return this.entityManager.getComponent<UiNumberField>(entity, UiNumberField);
    }
}

export const UI_NUMBER_FIELD_SYSTEMS: readonly SystemCtor<System>[] = [UiNumberFieldSystem, UiNumberFieldTextSystem];
