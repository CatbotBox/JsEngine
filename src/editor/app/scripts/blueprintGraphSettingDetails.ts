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
    setPredicted,
    setRoles,
} from "../../model/blueprints";
import type {BlueprintDocument, BlueprintEditor} from "../../model/blueprints";
import type {FieldValueCommit} from "../../model/fieldValueEdits";
import type {BlueprintDetailsBuild} from "./blueprintDetailsBuild";
import {buildNameLists} from "./blueprintNameListDetails";
import {toggleDrawer} from "./choiceDrawers";
import type {DrawerContext, InspectorDrawer} from "./inspectorDrawer";

export const GRAPH_SETTINGS_TYPE_NAME = "blueprint.graph";
export const COMPONENT_NAME_KEY = "name";
export const CATEGORY_KEY = "category";
export const INCLUDE_DISABLED_KEY = "includeDisabled";
export const ROLES_KEY = "roles";
export const PREDICTED_KEY = "predicted";
export const INCLUDES_DISABLED_TEXT = "Includes disabled entities";
export const PREDICTED_TEXT = "Predicted";

const TOGGLE_WIDGET = "toggle";
const SETTING_FIELDS: readonly EditorFieldDescription[] = [
    {key: COMPONENT_NAME_KEY, kind: "string", nullable: false},
    {key: CATEGORY_KEY, kind: "string", nullable: false},
    {key: INCLUDE_DISABLED_KEY, kind: "boolean"},
    {key: ROLES_KEY, kind: "enum", enumNames: BLUEPRINT_ROLES},
    {key: PREDICTED_KEY, kind: "boolean"},
];
const TOGGLE_TEXTS: Readonly<Record<string, string>> = {[INCLUDE_DISABLED_KEY]: INCLUDES_DISABLED_TEXT, [PREDICTED_KEY]: PREDICTED_TEXT};

function settingValueOf(document: BlueprintDocument, key: string): EditorFieldValue {
    const {component, settings} = document;
    if (key === COMPONENT_NAME_KEY) return component.name;
    if (key === CATEGORY_KEY) return component.category;
    if (key === PREDICTED_KEY) return settings.predicted;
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
        if (key === PREDICTED_KEY) return typeof value === "boolean" && setPredicted(editor, value) ? [value] : undefined;
        if (typeof value !== "string") return undefined;
        if (key === ROLES_KEY) return isBlueprintRoles(value) && setRoles(editor, value) ? [value] : undefined;
        return key === COMPONENT_NAME_KEY ? renamed(build, editor, value) : recategorised(build, editor, value);
    };
}

function toggleOrNone(context: DrawerContext, values: readonly EditorFieldValue[]): InspectorDrawer | undefined {
    const text = TOGGLE_TEXTS[context.field.key];
    return text === undefined ? undefined : toggleDrawer(context, values, TOGGLE_WIDGET, text);
}

export function buildGraphSettings(build: BlueprintDetailsBuild, root: Entity, document: BlueprintDocument): Entity[] {
    const {builder, form, canvas} = build, editor = canvas.editor;
    const currentValueOf = (key: string): EditorFieldValue => settingValueOf(editor.document ?? document, key);
    const parts = builder.rows(root, GRAPH_SETTINGS_TYPE_NAME, {
        typeName: GRAPH_SETTINGS_TYPE_NAME,
        fields: SETTING_FIELDS,
        valuesOf: key => [currentValueOf(key)],
        commitOf: field => settingCommit(build, field.key),
        endGesture: coalesceKey => editor.endGesture(coalesceKey),
        labelOrNoneOf: field => TOGGLE_TEXTS[field.key] === undefined ? field.key : undefined,
        drawerOf: toggleOrNone,
    });
    for (const {key} of SETTING_FIELDS) build.refreshers.push(() => form.show(GRAPH_SETTINGS_TYPE_NAME, key, [currentValueOf(key)]));
    return [...parts, ...buildNameLists(build, root, document)];
}
