import {EntityCommandBufferSystem, NULL_ENTITY, System} from "../core";
import type {Entity, EntityCommandBuffer} from "../core";
import {PointerButton} from "../input/pointerButton";
import {UiBox} from "./uiBox";
import {UiEvents} from "./uiEvents";
import type {UiChangeEvent, UiDragEvent, UiPressEvent} from "./uiEvents";
import {UiInputSystemGroup} from "./uiInputSystemGroup";
import {acceptsUiInput} from "./uiInputTarget";
import {UiInteractable} from "./uiInteractable";
import {UiLayout} from "./uiLayout";
import {UiNumberField} from "./uiNumberField";
import {SCRUB_THRESHOLD_UNITS, SCRUB_UNITS_PER_STEP} from "./uiNumberFieldSystem";
import {steppedNumber} from "./uiNumberValue";
import {UI_VECTOR_FIELD_PRIORITY} from "./uiSystemPriorities";
import {UiText} from "./uiText";
import {UiTextField} from "./uiTextField";
import {UiVectorField} from "./uiVectorField";
import {setVectorAxisValue, vectorAxisCount, vectorAxisValue} from "./uiVectorFieldAxes";
import type {UiVectorFieldView} from "./uiVectorFieldAxes";
import {UI_VECTOR_FIELD_PART_ROLES, UiVectorFieldPart} from "./uiVectorFieldPart";
import type {UiVectorFieldPartRole} from "./uiVectorFieldPart";
import {styleVectorLabel, styleVectorUnit, styleVectorValue, vectorLabelComponents, vectorPartName, vectorUnitComponents, vectorValueComponents} from "./uiVectorFieldParts";
import type {VectorPartLook} from "./uiVectorFieldParts";
import {UiVectorFieldState} from "./uiVectorFieldState";
import {UiVectorFieldThemeWatch, vectorFieldThemeOf} from "./uiVectorFieldTheme";

const INCLUDE_DISABLED = true;
const ROW_DIRECTION = "row";
const NO_GAP = 0;
const NO_UNITS = 0;
const FIELD_COMPONENTS = {read: {vector: UiVectorField, interactable: UiInteractable}};
const PART_COMPONENTS = {read: {owner: UiVectorFieldPart}};
const EVERY_PART = {includeEntity: true as const, includeDisabled: INCLUDE_DISABLED};

export class UiVectorFieldSystem extends System {
    private readonly _fields = this.createEntityQuery([UiVectorField, UiInteractable, UiVectorFieldState, UiLayout]);
    private readonly _parts = this.createEntityQuery([UiVectorFieldPart]);
    private readonly _changedFields = {includeEntity: true as const, includeDisabled: INCLUDE_DISABLED, filterLastUpdated: 0, structuralFilter: "additions" as const};
    private readonly _everyField = {includeEntity: true as const, includeDisabled: INCLUDE_DISABLED};
    private readonly _themeWatch = new UiVectorFieldThemeWatch();
    private _scrubbedLabel: Entity = NULL_ENTITY;
    private _scrubbing = false;
    private _scrubStartX = 0;
    private _scrubStartValue = 0;

    override systemGroup() {
        return UiInputSystemGroup;
    }

    override priority(): number {
        return UI_VECTOR_FIELD_PRIORITY;
    }

    protected onCreate() {
        this.requireAnyForUpdate(this._fields);
        this.world.ensureSystemExists(EntityCommandBufferSystem);
        this.world.resources.getOrCreate(UiEvents);
    }

    override onDisable(): void {
        this._scrubbedLabel = NULL_ENTITY;
    }

    onUpdate() {
        this.syncFields();
        const events = this.world.resources.getOrCreate(UiEvents);
        const all = events.events;
        const count = all.length;
        for (let i = 0; i < count; i++) {
            const event = all[i];
            if (event.type === "change") this.axisChanged(events, event);
            else if (event.type === "press" && event.button === PointerButton.Left) this.armScrub(event);
            else if (event.type === "drag" && event.button === PointerButton.Left && event.target === this._scrubbedLabel) this.scrub(events, event);
            else if (event.type === "release" && event.button === PointerButton.Left && event.target === this._scrubbedLabel) this._scrubbedLabel = NULL_ENTITY;
        }
    }

    private syncFields(): void {
        const theme = vectorFieldThemeOf(this.world);
        const themeChanged = this._themeWatch.differs(theme);
        if (themeChanged) this._themeWatch.record(theme);
        this._changedFields.filterLastUpdated = this.lastUpdateStamp;
        this._fields.stream(FIELD_COMPONENTS, themeChanged ? this._everyField : this._changedFields)
            .consume(({entity, vector, interactable}) => this.syncField(entity, {vector, disabled: interactable.disabled, theme}));
    }

    private syncField(entity: Entity, look: VectorPartLook): void {
        const entityManager = this.entityManager;
        const layout = entityManager.getComponent<UiLayout>(entity, UiLayout)!;
        layout.direction = ROW_DIRECTION;
        layout.gap = NO_GAP;
        const state = entityManager.getComponent<UiVectorFieldState>(entity, UiVectorFieldState)!;
        if (this.builtFor(state, look.vector)) this.restyle(state, look);
        else this.rebuild(entity, state, look);
    }

    private builtFor(state: Readonly<UiVectorFieldState>, vector: UiVectorFieldView): boolean {
        const axes = vectorAxisCount(vector);
        const units = vector.unit.length > 0 ? axes : NO_UNITS;
        return state.labels.length === axes && state.values.length === axes && state.units.length === units;
    }

    private rebuild(entity: Entity, state: UiVectorFieldState, look: VectorPartLook): void {
        const buffer = this.world.getOrCreateSystem(EntityCommandBufferSystem).getEntityCommandBuffer();
        this.destroyParts(entity, state, buffer);
        const entityManager = this.entityManager;
        const axes = vectorAxisCount(look.vector);
        const withUnits = look.vector.unit.length > 0;
        const labels: Entity[] = [], values: Entity[] = [], units: Entity[] = [];
        for (let axis = 0; axis < axes; axis++) {
            labels.push(buffer.createEntity(vectorPartName(entityManager, entity, axis, UI_VECTOR_FIELD_PART_ROLES.label), vectorLabelComponents(look, entity, axis)));
            values.push(buffer.createEntity(vectorPartName(entityManager, entity, axis, UI_VECTOR_FIELD_PART_ROLES.value), vectorValueComponents(look, entity, axis)));
            if (withUnits) units.push(buffer.createEntity(vectorPartName(entityManager, entity, axis, UI_VECTOR_FIELD_PART_ROLES.unit), vectorUnitComponents(look, entity, axis)));
        }
        state.labels = labels;
        state.values = values;
        state.units = units;
    }

    private destroyParts(entity: Entity, state: Readonly<UiVectorFieldState>, buffer: EntityCommandBuffer): void {
        const entityManager = this.entityManager;
        for (const parts of [state.labels, state.values, state.units]) {
            for (let i = 0; i < parts.length; i++) {
                if (!entityManager.exists(parts[i])) buffer.destroyEntity(parts[i]);
            }
        }
        this._parts.stream(PART_COMPONENTS, EVERY_PART).consume(({entity: part, owner}) => {
            if (owner.field === entity) buffer.destroyEntity(part);
        });
    }

    private restyle(state: Readonly<UiVectorFieldState>, look: VectorPartLook): void {
        const entityManager = this.entityManager;
        for (let axis = 0; axis < state.values.length; axis++) {
            const label = state.labels[axis], value = state.values[axis];
            if (entityManager.exists(label)) {
                styleVectorLabel(look, axis, entityManager.getComponent<UiText>(label, UiText)!, entityManager.getComponent<UiLayout>(label, UiLayout)!,
                    entityManager.getComponent<UiInteractable>(label, UiInteractable)!);
            }
            if (entityManager.exists(value)) {
                styleVectorValue(look, axis, entityManager.getComponent<UiNumberField>(value, UiNumberField)!, entityManager.getComponent<UiTextField>(value, UiTextField)!,
                    entityManager.getComponent<UiBox>(value, UiBox)!, entityManager.getComponent<UiInteractable>(value, UiInteractable)!);
            }
            if (axis < state.units.length && entityManager.exists(state.units[axis])) styleVectorUnit(look, entityManager.getComponent<UiText>(state.units[axis], UiText)!);
        }
    }

    private axisChanged(events: UiEvents, change: UiChangeEvent): void {
        const part = this.partOf(change.target, UI_VECTOR_FIELD_PART_ROLES.value);
        const number = part === undefined ? undefined : this.entityManager.getComponent<UiNumberField>(change.target, UiNumberField);
        if (part === undefined || number === undefined) return;
        this.writeAxis(events, part, number.value, change.target, change.x, change.y);
    }

    private armScrub(press: UiPressEvent): void {
        this._scrubbedLabel = NULL_ENTITY;
        const part = this.scrubbablePart(press.target);
        if (part === undefined) return;
        this._scrubbedLabel = press.target;
        this._scrubbing = false;
        this._scrubStartX = press.x;
        this._scrubStartValue = this.valueFieldOf(part)?.value ?? vectorAxisValue(this.vectorOf(part)!, part.axis);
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
        const value = steppedNumber(this._scrubStartValue, Math.trunc(distance / SCRUB_UNITS_PER_STEP), vector);
        const number = this.valueFieldOf(part);
        if (number !== undefined) number.value = value;
        this.writeAxis(events, part, value, drag.origin, drag.x, drag.y);
    }

    private writeAxis(events: UiEvents, part: Readonly<UiVectorFieldPart>, value: number, origin: Entity, x: number, y: number): void {
        const vector = this.vectorOf(part);
        if (vector === undefined || vectorAxisValue(vector, part.axis) === value) return;
        setVectorAxisValue(vector, part.axis, value);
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
