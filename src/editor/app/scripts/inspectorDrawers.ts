import type {EditorFieldDescription, EditorFieldValue} from "../../editorProtocol";
import {VEC2_AXES, VEC3_AXES} from "../../model/vectorFieldValues";
import {enumDrawer, toggleDrawer} from "./choiceDrawers";
import {colorDrawer} from "./colorDrawer";
import type {DrawerContext, InspectorDrawer} from "./inspectorDrawer";
import {numberDrawer} from "./numberDrawer";
import {rotationDrawer} from "./rotationDrawer";
import {readOnlyDrawer, stringDrawer} from "./textDrawers";
import {textColorDrawer} from "./textColorDrawer";
import {vectorDrawer} from "./vectorDrawer";

const BOOLEAN_WIDGET_NAME = "boolean";

export function isReadOnlyField(field: EditorFieldDescription): boolean {
    switch (field.kind) {
        case "number":
        case "integer":
            return field.nullable === true || field.uncapped === true;
        case "string":
            return field.typeName !== undefined;
        case "vec2":
        case "vec3":
        case "rotation":
        case "rgb":
        case "textColor":
        case "boolean":
        case "enum":
            return false;
        default:
            return true;
    }
}

export function drawerFor(context: DrawerContext, values: readonly EditorFieldValue[]): InspectorDrawer {
    const field = context.field;
    if (isReadOnlyField(field)) return readOnlyDrawer(context, values);
    switch (field.kind) {
        case "number":
        case "integer":
            return numberDrawer(context, field, values);
        case "vec2":
            return vectorDrawer(context, VEC2_AXES, values);
        case "vec3":
            return vectorDrawer(context, VEC3_AXES, values);
        case "rotation":
            return rotationDrawer(context, values);
        case "rgb":
            return colorDrawer(context, values);
        case "textColor":
            return textColorDrawer(context, values);
        case "boolean":
            return toggleDrawer(context, values, BOOLEAN_WIDGET_NAME);
        case "string":
            return stringDrawer(context, field.nullable, values);
        case "enum":
            return enumDrawer(context, field.enumNames, values);
        default:
            return readOnlyDrawer(context, values);
    }
}
