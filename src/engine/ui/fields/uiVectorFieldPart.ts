import {Component, NULL_ENTITY} from "../../core";
import type {Entity} from "../../core";

export type UiVectorFieldPartRole = "label" | "value" | "unit";

export const UI_VECTOR_FIELD_PART_ROLES: Readonly<Record<UiVectorFieldPartRole, UiVectorFieldPartRole>> = {label: "label", value: "value", unit: "unit"};

export const NO_VECTOR_AXIS = -1;

export class UiVectorFieldPart extends Component {
    public field: Entity = NULL_ENTITY;
    public axis = NO_VECTOR_AXIS;
    public role: UiVectorFieldPartRole = UI_VECTOR_FIELD_PART_ROLES.value;
}
