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
import {detailsRows} from "./blueprintDetailsSections";

export const GRAPH_SETTINGS_TYPE_NAME = "blueprint.graph";
export const COMPONENT_NAME_KEY = "name";
export const CATEGORY_KEY = "category";
export const INCLUDE_DISABLED_KEY = "includeDisabled";
export const ROLES_KEY = "roles";
export const PREDICTED_KEY = "predicted";
export const GRAPH_SECTION_KEY = "graph";
export const GRAPH_HEADING = "Graph";

const SETTING_FIELDS: readonly EditorFieldDescription[] = [
    {key: COMPONENT_NAME_KEY, kind: "string", nullable: false},
    {key: CATEGORY_KEY, kind: "string", nullable: false},
    {key: ROLES_KEY, kind: "enum", enumNames: BLUEPRINT_ROLES},
    {key: INCLUDE_DISABLED_KEY, kind: "boolean"},
    {key: PREDICTED_KEY, kind: "boolean"},
];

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

export function buildGraphSettings(build: BlueprintDetailsBuild, parent: Entity, document: BlueprintDocument): Entity[] {
    const {form, canvas} = build, editor = canvas.editor;
    const currentValueOf = (key: string): EditorFieldValue => settingValueOf(editor.document ?? document, key);
    const rows = detailsRows(build, parent, GRAPH_SETTINGS_TYPE_NAME, {
        typeName: GRAPH_SETTINGS_TYPE_NAME,
        fields: SETTING_FIELDS,
        valuesOf: key => [currentValueOf(key)],
        commitOf: field => settingCommit(build, field.key),
        endGesture: coalesceKey => editor.endGesture(coalesceKey),
    });
    for (const {key} of SETTING_FIELDS) build.refreshers.push(() => form.show(GRAPH_SETTINGS_TYPE_NAME, key, [currentValueOf(key)]));
    return rows;
}
