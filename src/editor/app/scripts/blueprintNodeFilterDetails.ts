import type {Entity} from "@jsengine/engine/core";
import type {EditorFieldDescription, EditorFieldValue} from "../../editorProtocol";
import {addNodeListedName, flagSettingsOf, graphPaletteOf, INCLUDE_DISABLED_SETTING, listChoicesOf, listSettingsOf, nodeNamesListedIn, removeNodeListedName, setNodeFlag} from "../../model/blueprints";
import type {BlueprintNode} from "../../model/blueprints";
import type {BlueprintDetailsBuild} from "./blueprintDetailsBuild";
import {INCLUDES_DISABLED_TEXT} from "./blueprintGraphSettingDetails";
import {buildListedNames} from "./blueprintNameListDetails";
import {toggleDrawer} from "./choiceDrawers";

interface NodeListLook {
    readonly heading: string;
    readonly placeholder: string;
    readonly emptyLabel: string;
}

export const NODE_LIST_LOOKS: Readonly<Record<string, NodeListLook>> = {
    with: {heading: "With", placeholder: "Search components", emptyLabel: "Add a component"},
    without: {heading: "Without", placeholder: "Search components", emptyLabel: "Add a component"},
};

const FLAG_LABELS: Readonly<Record<string, string>> = {[INCLUDE_DISABLED_SETTING]: INCLUDES_DISABLED_TEXT};
const TOGGLE_WIDGET = "toggle";

export function nodeListTypeName(nodeId: string, setting: string): string {
    return `blueprint.node.${nodeId}.${setting}`;
}

export function nodeFlagsTypeName(nodeId: string): string {
    return `blueprint.node.${nodeId}.flags`;
}

export function filterSettingsOf(type: string): readonly string[] {
    return [...listSettingsOf(type), ...flagSettingsOf(type)];
}

function lookOf(setting: string): NodeListLook {
    return NODE_LIST_LOOKS[setting] ?? {heading: setting, placeholder: NODE_LIST_LOOKS.with.placeholder, emptyLabel: NODE_LIST_LOOKS.with.emptyLabel};
}

function buildFlags(build: BlueprintDetailsBuild, root: Entity, stored: BlueprintNode): Entity[] {
    const editor = build.canvas.editor, flags = flagSettingsOf(stored.type), typeName = nodeFlagsTypeName(stored.id);
    if (flags.length === 0) return [];
    const valueOf = (key: string): EditorFieldValue => editor.document?.nodes.find(node => node.id === stored.id)?.values[key] === true;
    for (const key of flags) build.refreshers.push(() => build.form.show(typeName, key, [valueOf(key)]));
    return build.builder.rows(root, typeName, {
        typeName,
        fields: flags.map((key): EditorFieldDescription => ({key, kind: "boolean"})),
        valuesOf: key => [valueOf(key)],
        commitOf: field => async (_before, after) => typeof after[0] === "boolean" && setNodeFlag(editor, stored.id, field.key, after[0]) ? [after[0]] : undefined,
        endGesture: coalesceKey => editor.endGesture(coalesceKey),
        labelOrNoneOf: () => undefined,
        drawerOf: (context, values) => toggleDrawer(context, values, TOGGLE_WIDGET, FLAG_LABELS[context.field.key] ?? context.field.key),
    });
}

export function buildNodeFilters(build: BlueprintDetailsBuild, root: Entity, stored: BlueprintNode): Entity[] {
    const editor = build.canvas.editor, currentValues = () => editor.document?.nodes.find(node => node.id === stored.id)?.values ?? stored.values;
    const lists = listSettingsOf(stored.type).flatMap(setting => buildListedNames(build, root, {
        ...lookOf(setting),
        key: setting,
        typeName: nodeListTypeName(stored.id, setting),
        names: nodeNamesListedIn(stored.values, setting),
        choices: () => listChoicesOf(graphPaletteOf(editor), stored.type, currentValues()),
        add: name => addNodeListedName(editor, stored.id, setting, name),
        remove: index => removeNodeListedName(editor, stored.id, setting, index),
    }));
    return [...lists, ...buildFlags(build, root, stored)];
}
