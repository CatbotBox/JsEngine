import type {Component, Entity, EntityManager} from "../../core";
import {TextColor} from "../../rendering/textColor";
import {Parent} from "../../translation/parent";
import {UiBox} from "../node/uiBox";
import {UiInteractable} from "../input/uiInteractable";
import {UiLayout} from "../node/uiLayout";
import {UiNumberField} from "./uiNumberField";
import {UiSize} from "../node/uiSize";
import {UiText} from "../node/uiText";
import {UiTextField} from "../textField/uiTextField";
import {isVectorAxisMixed, VECTOR_AXIS_KEYS, vectorAxisLabel, vectorAxisValue} from "./uiVectorFieldAxes";
import type {UiVectorFieldView} from "./uiVectorFieldAxes";
import {UI_VECTOR_FIELD_PART_ROLES, UiVectorFieldPart} from "./uiVectorFieldPart";
import type {UiVectorFieldPartRole} from "./uiVectorFieldPart";
import type {UiVectorFieldTheme} from "./uiVectorFieldTheme";
import {vectorLabelColor} from "./uiVectorFieldTheme";

const FIRST_AXIS = 0;
const NO_GAP = 0;
const FILL_WEIGHT = 1;
const UNNAMED_FIELD = "vectorField";
const LABEL_NAME_SUFFIX = "Label";
const UNIT_NAME_SUFFIX = "Unit";

export interface VectorPartLook {
    readonly vector: UiVectorFieldView;
    readonly disabled: boolean;
    readonly theme: Readonly<UiVectorFieldTheme>;
}

function vectorPart(field: Entity, axis: number, role: UiVectorFieldPartRole): UiVectorFieldPart {
    const part = new UiVectorFieldPart();
    part.field = field;
    part.axis = axis;
    part.role = role;
    return part;
}

function labelColor(look: VectorPartLook, axis: number): TextColor {
    return look.disabled ? look.theme.disabledColor : vectorLabelColor(look.theme, axis);
}

function valueColor(look: VectorPartLook): TextColor {
    return look.disabled ? look.theme.disabledColor : TextColor.DEFAULT;
}

function unitColor(look: VectorPartLook): TextColor {
    return look.disabled ? look.theme.disabledColor : look.theme.unitColor;
}

export function styleVectorLabel(look: VectorPartLook, axis: number, text: UiText, layout: UiLayout, interactable: UiInteractable): void {
    text.text = vectorAxisLabel(look.vector, axis);
    text.foreground = labelColor(look, axis);
    layout.paddingLeft = axis === FIRST_AXIS ? NO_GAP : look.theme.axisGap;
    layout.paddingRight = look.theme.labelGap;
    interactable.disabled = look.disabled;
}

export function styleVectorValue(look: VectorPartLook, axis: number, number: UiNumberField, textField: UiTextField, box: UiBox, interactable: UiInteractable): void {
    const vector = look.vector;
    number.value = vectorAxisValue(vector, axis);
    number.mixed = isVectorAxisMixed(vector, axis);
    number.min = vector.min;
    number.max = vector.max;
    number.step = vector.step;
    number.decimals = vector.decimals;
    number.exact = vector.exact;
    textField.foreground = valueColor(look);
    box.background = look.theme.fieldBackground;
    box.focusedBackground = look.theme.focusedFieldBackground;
    interactable.disabled = look.disabled;
}

export function styleVectorUnit(look: VectorPartLook, text: UiText): void {
    text.text = look.vector.unit;
    text.foreground = unitColor(look);
}

export function vectorPartName(entityManager: EntityManager, field: Entity, axis: number, role: UiVectorFieldPartRole): string {
    const base = `${entityManager.nameOf(field) ?? UNNAMED_FIELD}.${VECTOR_AXIS_KEYS[axis]}`;
    if (role === UI_VECTOR_FIELD_PART_ROLES.label) return base + LABEL_NAME_SUFFIX;
    return role === UI_VECTOR_FIELD_PART_ROLES.unit ? base + UNIT_NAME_SUFFIX : base;
}

export function vectorLabelComponents(look: VectorPartLook, field: Entity, axis: number): Component[] {
    const text = new UiText(), layout = new UiLayout(), interactable = new UiInteractable();
    interactable.click = false;
    interactable.drag = true;
    styleVectorLabel(look, axis, text, layout, interactable);
    return [vectorPart(field, axis, UI_VECTOR_FIELD_PART_ROLES.label), text, layout, interactable, new Parent(field)];
}

function axisShare(): UiSize {
    const size = new UiSize();
    size.widthMode = "fill";
    size.width = FILL_WEIGHT;
    return size;
}

export function vectorValueComponents(look: VectorPartLook, field: Entity, axis: number): Component[] {
    const number = new UiNumberField(), textField = new UiTextField(), box = new UiBox(), interactable = new UiInteractable();
    const unitTakesShare = look.vector.unit.length > 0;
    styleVectorValue(look, axis, number, textField, box, interactable);
    const parts: Component[] = [vectorPart(field, axis, UI_VECTOR_FIELD_PART_ROLES.value), number, textField, box, interactable, new Parent(field)];
    if (!unitTakesShare) parts.push(axisShare());
    return parts;
}

export function vectorUnitComponents(look: VectorPartLook, field: Entity, axis: number): Component[] {
    const text = new UiText();
    styleVectorUnit(look, text);
    return [vectorPart(field, axis, UI_VECTOR_FIELD_PART_ROLES.unit), text, axisShare(), new Parent(field)];
}
