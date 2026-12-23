import {EntityCommandBuffer, System} from "../../core";
import type {Entity} from "../../core";
import {UiBox} from "../node/uiBox";
import {UiInputSystemGroup} from "../input/uiInputSystemGroup";
import {UiInteractable} from "../input/uiInteractable";
import {UiLayout} from "../node/uiLayout";
import {UiNumberField} from "./uiNumberField";
import {UiText} from "../node/uiText";
import {UiTextField} from "../textField/uiTextField";
import {UiVectorField} from "./uiVectorField";
import {vectorAxisCount} from "./uiVectorFieldAxes";
import type {UiVectorFieldView} from "./uiVectorFieldAxes";
import {UI_VECTOR_FIELD_PART_ROLES, UiVectorFieldPart} from "./uiVectorFieldPart";
import {styleVectorLabel, styleVectorUnit, styleVectorValue, vectorLabelComponents, vectorPartName, vectorUnitComponents, vectorValueComponents} from "./uiVectorFieldParts";
import type {VectorPartLook} from "./uiVectorFieldParts";
import {UiVectorFieldState} from "./uiVectorFieldState";
import {builtInUiVectorFieldTheme, vectorFieldThemeOf} from "./uiVectorFieldTheme";
import {UiThemeWatch} from "../uiThemeWatch";
import {UiPointerSystem} from "../input/uiPointerSystem";
import type {SystemCtor} from "../../core/system";

const INCLUDE_DISABLED = true;
const ROW_DIRECTION = "row";
const NO_GAP = 0;
const NO_UNITS = 0;
const FIELD_COMPONENTS = {read: {vector: UiVectorField, interactable: UiInteractable}};
const PART_COMPONENTS = {read: {owner: UiVectorFieldPart}};
const EVERY_PART = {includeEntity: true as const, includeDisabled: INCLUDE_DISABLED};

export class UiVectorFieldSyncSystem extends System {
    private readonly _fields = this.createEntityQuery([UiVectorField, UiInteractable, UiVectorFieldState, UiLayout]);
    private readonly _parts = this.createEntityQuery([UiVectorFieldPart]);
    private readonly _changedFields = {includeEntity: true as const, includeDisabled: INCLUDE_DISABLED, filterLastUpdated: 0, structuralFilter: "additions" as const};
    private readonly _everyField = {includeEntity: true as const, includeDisabled: INCLUDE_DISABLED};
    private readonly _themeWatch = new UiThemeWatch(builtInUiVectorFieldTheme());
    private readonly _buffer = new EntityCommandBuffer();

    override systemGroup() {
        return UiInputSystemGroup;
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [UiPointerSystem];
    }

    protected onCreate() {
        this.requireAnyForUpdate(this._fields);
    }

    onUpdate() {
        const theme = vectorFieldThemeOf(this.world);
        const themeChanged = this._themeWatch.changed(theme);
        this._changedFields.filterLastUpdated = this.lastUpdateStamp;
        this._fields.stream(FIELD_COMPONENTS, themeChanged ? this._everyField : this._changedFields)
            .consume(({entity, vector, interactable}) => this.syncField(entity, {vector, disabled: interactable.disabled, theme}));
        if (!this._buffer.isEmpty) this._buffer.playback(this.entityManager);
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
        const buffer = this._buffer;
        this.destroyParts(entity);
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

    private destroyParts(entity: Entity): void {
        const buffer = this._buffer;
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
}
