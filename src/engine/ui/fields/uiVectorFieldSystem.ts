import {NULL_ENTITY, System} from "../../core";
import type {Entity} from "../../core";
import {PointerButton} from "../../input/pointerButton";
import {UiEvents} from "../input/uiEvents";
import type {UiChangeEvent, UiDragEvent, UiPressEvent, UiStepEvent} from "../input/uiEvents";
import {UiInputSystemGroup} from "../input/uiInputSystemGroup";
import {acceptsUiInput} from "../input/uiInputTarget";
import {UiNumberField} from "./uiNumberField";
import {UiNumberFieldSystem} from "./uiNumberFieldSystem";
import {steppedNumber} from "./uiNumberValue";
import {draggedSteps, SCRUB_THRESHOLD_UNITS, UiStepGesture} from "./uiStepGesture";
import {UiVectorField} from "./uiVectorField";
import {isVectorAxisMixed, setVectorAxisValue, vectorAxisBit, vectorAxisCount, vectorAxisValue} from "./uiVectorFieldAxes";
import {UI_VECTOR_FIELD_PART_ROLES, UiVectorFieldPart} from "./uiVectorFieldPart";
import type {UiVectorFieldPartRole} from "./uiVectorFieldPart";
import {UiVectorFieldState} from "./uiVectorFieldState";
import {UiTextFieldHostSystem} from "../textField/uiTextFieldHostSystem";
import {UiVectorFieldOrderSystem} from "./uiVectorFieldOrderSystem";
import {UiVectorFieldSyncSystem} from "./uiVectorFieldSyncSystem";
import type {SystemCtor} from "../../core/system";

export class UiVectorFieldSystem extends System {
    private readonly _fields = this.createEntityQuery([UiVectorField, UiVectorFieldState]);
    private _scrubbedLabel: Entity = NULL_ENTITY;
    private _scrubbing = false;
    private _scrubStartX = 0;
    private _scrubStartValue = 0;
    private _scrubsMixed = false;
    private readonly _mixedScrub = new UiStepGesture();

    override systemGroup() {
        return UiInputSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [UiNumberFieldSystem, UiTextFieldHostSystem];
    }

    protected onCreate() {
        this.requireAnyForUpdate(this._fields);
        this.world.resources.getOrCreate(UiEvents);
    }

    override onDisable(): void {
        this._scrubbedLabel = NULL_ENTITY;
    }

    onUpdate() {
        const events = this.world.resources.getOrCreate(UiEvents);
        const all = events.events;
        const count = all.length;
        for (let i = 0; i < count; i++) {
            const event = all[i];
            if (event.type === "change") this.axisChanged(events, event);
            else if (event.type === "step") this.axisStepped(events, event);
            else if (event.type === "press" && event.button === PointerButton.Left) this.armScrub(event);
            else if (event.type === "drag" && event.button === PointerButton.Left && event.target === this._scrubbedLabel) this.scrub(events, event);
            else if (event.type === "release" && event.button === PointerButton.Left && event.target === this._scrubbedLabel) this._scrubbedLabel = NULL_ENTITY;
        }
    }

    private axisChanged(events: UiEvents, change: UiChangeEvent): void {
        const part = this.partOf(change.target, UI_VECTOR_FIELD_PART_ROLES.value);
        const number = part === undefined ? undefined : this.entityManager.getComponent<UiNumberField>(change.target, UiNumberField);
        if (part === undefined || number === undefined) return;
        this.writeAxis(events, part, number.value, change.target, change.x, change.y);
    }

    private axisStepped(events: UiEvents, step: UiStepEvent): void {
        const part = this.partOf(step.target, UI_VECTOR_FIELD_PART_ROLES.value);
        if (part === undefined || this.vectorOf(part) === undefined) return;
        const forwarded = events.emit("step", part.field, step.target, step.x, step.y);
        forwarded.index = part.axis;
        forwarded.steps = step.steps;
        forwarded.begins = step.begins;
    }

    private armScrub(press: UiPressEvent): void {
        this._scrubbedLabel = NULL_ENTITY;
        const part = this.scrubbablePart(press.target);
        const vector = part === undefined ? undefined : this.vectorOf(part);
        if (part === undefined || vector === undefined) return;
        this._scrubbedLabel = press.target;
        this._scrubbing = false;
        this._scrubStartX = press.x;
        this._scrubStartValue = this.valueFieldOf(part)?.value ?? vectorAxisValue(vector, part.axis);
        this._scrubsMixed = isVectorAxisMixed(vector, part.axis);
        this._mixedScrub.start();
    }

    private scrub(events: UiEvents, drag: UiDragEvent): void {
        const part = this.scrubbablePart(drag.target);
        const vector = part === undefined ? undefined : this.vectorOf(part);
        if (part === undefined || vector === undefined) {
            this._scrubbedLabel = NULL_ENTITY;
            return;
        }
        const distance = drag.x - this._scrubStartX;
        if (!this._scrubbing && Math.abs(distance) < SCRUB_THRESHOLD_UNITS) return;
        this._scrubbing = true;
        const steps = draggedSteps(distance);
        if (this._scrubsMixed) {
            this._mixedScrub.dragTo(events, {target: part.field, index: part.axis}, drag, steps);
            return;
        }
        const value = steppedNumber(this._scrubStartValue, steps, vector);
        const number = this.valueFieldOf(part);
        if (number !== undefined) number.value = value;
        this.writeAxis(events, part, value, drag.origin, drag.x, drag.y);
    }

    private writeAxis(events: UiEvents, part: Readonly<UiVectorFieldPart>, value: number, origin: Entity, x: number, y: number): void {
        const vector = this.vectorOf(part);
        if (vector === undefined || (vectorAxisValue(vector, part.axis) === value && !isVectorAxisMixed(vector, part.axis))) return;
        setVectorAxisValue(vector, part.axis, value);
        vector.mixedAxes &= ~vectorAxisBit(part.axis);
        events.emit("change", part.field, origin, x, y);
    }

    private scrubbablePart(label: Entity): Readonly<UiVectorFieldPart> | undefined {
        const part = this.partOf(label, UI_VECTOR_FIELD_PART_ROLES.label);
        if (part === undefined || !acceptsUiInput(this.entityManager, label) || !acceptsUiInput(this.entityManager, part.field)) return undefined;
        return this.vectorOf(part) === undefined ? undefined : part;
    }

    private partOf(entity: Entity, role: UiVectorFieldPartRole): Readonly<UiVectorFieldPart> | undefined {
        const entityManager = this.entityManager;
        if (!entityManager.exists(entity)) return undefined;
        const part = entityManager.getComponent<UiVectorFieldPart>(entity, UiVectorFieldPart);
        return part?.role === role && entityManager.exists(part.field) ? part : undefined;
    }

    private vectorOf(part: Readonly<UiVectorFieldPart>): UiVectorField | undefined {
        const vector = this.entityManager.getComponent<UiVectorField>(part.field, UiVectorField);
        return vector === undefined || part.axis >= vectorAxisCount(vector) ? undefined : vector;
    }

    private valueFieldOf(part: Readonly<UiVectorFieldPart>): UiNumberField | undefined {
        const value = this.entityManager.getComponent<UiVectorFieldState>(part.field, UiVectorFieldState)?.values[part.axis];
        if (value === undefined || !this.entityManager.exists(value)) return undefined;
        return this.entityManager.getComponent<UiNumberField>(value, UiNumberField);
    }
}

export const UI_VECTOR_FIELD_SYSTEMS: readonly SystemCtor<System>[] = [UiVectorFieldSyncSystem, UiVectorFieldSystem, UiVectorFieldOrderSystem];
