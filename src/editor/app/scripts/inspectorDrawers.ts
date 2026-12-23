import type {EditorFieldValue} from "../../editorProtocol";
import {isAnimationClipField} from "../../model/animationClipChoices";
import {VEC2_AXES, VEC3_AXES} from "../../model/vectorFieldValues";
import {enumDrawer, toggleDrawer} from "./choiceDrawers";
import {animationClipDrawer} from "./clipDrawer";
import {colorDrawer} from "./colorDrawer";
import {extensionDrawerOrNone} from "./extensionDrawer";
import type {DrawerContext, InspectorDrawer} from "./inspectorDrawer";
import {jsonDrawer} from "./jsonDrawer";
import {listDrawer} from "./listDrawer";
import {numberDrawer} from "./numberDrawer";
import {assetDrawer, entityDrawer} from "./referenceDrawers";
import {rotationDrawer} from "./rotationDrawer";
import {structDrawer} from "./structDrawer";
import {stringDrawer, textLinesDrawer} from "./textDrawers";
import {textColorDrawer} from "./textColorDrawer";
import {vectorDrawer} from "./vectorDrawer";

const BOOLEAN_WIDGET_NAME = "boolean";

function builtInDrawer(context: DrawerContext, values: readonly EditorFieldValue[]): InspectorDrawer {
    const field = context.field;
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
            return isAnimationClipField(field) ? animationClipDrawer(context, field.nullable, values) : stringDrawer(context, field.nullable, values);
        case "enum":
            return enumDrawer(context, field.enumNames, values);
        case "entity":
            return entityDrawer(context, field.nullable, values);
        case "asset":
            return assetDrawer(context, field, values, drawerFor);
        case "list":
            return listDrawer(context, field, values, drawerFor);
        case "struct":
            return structDrawer(context, field, values, drawerFor);
        case "textLines":
            return textLinesDrawer(context, values);
        case "custom":
            return jsonDrawer(context, values);
    }
}

export function drawerFor(context: DrawerContext, values: readonly EditorFieldValue[]): InspectorDrawer {
    return extensionDrawerOrNone(context, values) ?? builtInDrawer(context, values);
}
