import type {Entity} from "@jsengine/engine/core";
import type {EditorFieldDescription, EditorFieldValue} from "../../editorProtocol";
import {
    BLUEPRINT_ROLES,
    componentRenameProblem,
    EMPTY_CATEGORY_PROBLEM,
    isBlueprintRoles,
    knownBlueprintNamesOf,
    renameComponent,
    setCategory,
    setIncludeDisabled,
    setRoles,
} from "../../model/blueprints";
import type {BlueprintDocument, BlueprintEditor} from "../../model/blueprints";
import type {FieldValueCommit} from "../../model/fieldValueEdits";
import {detailsLine} from "./blueprintDetailsBuild";
import type {BlueprintDetailsBuild} from "./blueprintDetailsBuild";
import {buildNameLists} from "./blueprintNameListDetails";
import {toggleDrawer} from "./choiceDrawers";
import type {DrawerContext, InspectorDrawer} from "./inspectorDrawer";

export const GRAPH_SETTINGS_TYPE_NAME = "blueprint.graph";
export const COMPONENT_NAME_KEY = "name";
export const CATEGORY_KEY = "category";
export const INCLUDE_DISABLED_KEY = "includeDisabled";
export const ROLES_KEY = "roles";
export const INCLUDES_DISABLED_TEXT = "Includes disabled entities";
export const PREDICTED_TEXT = "Predicted: not supported yet";

const TOGGLE_WIDGET = "toggle";
const SETTING_FIELDS: readonly EditorFieldDescription[] = [
    {key: COMPONENT_NAME_KEY, kind: "string", nullable: false},
    {key: CATEGORY_KEY, kind: "string", nullable: false},
    {key: INCLUDE_DISABLED_KEY, kind: "boolean"},
    {key: ROLES_KEY, kind: "enum", enumNames: BLUEPRINT_ROLES},
];

function settingValueOf(document: BlueprintDocument, key: string): EditorFieldValue {
    const {component, settings} = document;
    if (key === COMPONENT_NAME_KEY) return component.name;
    if (key === CATEGORY_KEY) return component.category;
    return key === INCLUDE_DISABLED_KEY ? component.includeDisabled : settings.roles;
}

function renamed(build: BlueprintDetailsBuild, editor: BlueprintEditor, name: string): readonly EditorFieldValue[] | undefined {
    const problem = componentRenameProblem(name, knownBlueprintNamesOf(editor.report));
    if (problem !== undefined) build.workspace.notice("warn", problem);
    return problem === undefined && renameComponent(editor, name) ? [editor.document?.component.name ?? name] : undefined;
}

function recategorised(build: BlueprintDetailsBuild, editor: BlueprintEditor, category: string): readonly EditorFieldValue[] | undefined {
    if (category.trim() === "") build.workspace.notice("warn", EMPTY_CATEGORY_PROBLEM);
    return category.trim() !== "" && setCategory(editor, category) ? [category.trim()] : undefined;
}

function settingCommit(build: BlueprintDetailsBuild, key: string): FieldValueCommit {
    const editor = build.canvas.editor;
    return async (_before, after) => {
        const value = after[0];
        if (key === INCLUDE_DISABLED_KEY) return typeof value === "boolean" && setIncludeDisabled(editor, value) ? [value] : undefined;
        if (typeof value !== "string") return undefined;
        if (key === ROLES_KEY) return isBlueprintRoles(value) && setRoles(editor, value) ? [value] : undefined;
        return key === COMPONENT_NAME_KEY ? renamed(build, editor, value) : recategorised(build, editor, value);
    };
}

function includeDisabledDrawer(context: DrawerContext, values: readonly EditorFieldValue[]): InspectorDrawer {
    return toggleDrawer(context, values, TOGGLE_WIDGET, INCLUDES_DISABLED_TEXT);
}

export function buildGraphSettings(build: BlueprintDetailsBuild, root: Entity, document: BlueprintDocument): Entity[] {
    const {builder, form, canvas, look} = build, editor = canvas.editor;
    const currentValueOf = (key: string): EditorFieldValue => settingValueOf(editor.document ?? document, key);
    const parts = builder.rows(root, GRAPH_SETTINGS_TYPE_NAME, {
        typeName: GRAPH_SETTINGS_TYPE_NAME,
        fields: SETTING_FIELDS,
        valuesOf: key => [currentValueOf(key)],
        commitOf: field => settingCommit(build, field.key),
        endGesture: coalesceKey => editor.endGesture(coalesceKey),
        labelOrNoneOf: field => field.key === INCLUDE_DISABLED_KEY ? undefined : field.key,
        drawerOf: (context, values) => context.field.key === INCLUDE_DISABLED_KEY ? includeDisabledDrawer(context, values) : undefined,
    });
    for (const key of [COMPONENT_NAME_KEY, CATEGORY_KEY]) build.refreshers.push(() => form.show(GRAPH_SETTINGS_TYPE_NAME, key, [currentValueOf(key)]));
    if (document.settings.predicted) parts.push(detailsLine(build, root, "predicted", PREDICTED_TEXT, look.note));
    return [...parts, ...buildNameLists(build, root, document)];
}
