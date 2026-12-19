import type {Entity} from "@jsengine/engine/core";
import type {EditorFieldDescription, EditorFieldValue} from "../../editorProtocol";
import {addNodeListedName, flagSettingsOf, graphPaletteOf, listChoicesOf, listSettingsOf, nodeNamesListedIn, removeNodeListedName, setNodeFlag} from "../../model/blueprints";
import type {BlueprintNode} from "../../model/blueprints";
import type {BlueprintDetailsBuild} from "./blueprintDetailsBuild";
import {buildSection, detailsRows, sentenceCaseOf} from "./blueprintDetailsSections";
import {buildListedNamesGroup, SEARCH_COMPONENTS_TEXT} from "./blueprintNameListDetails";

export const FILTERS_SECTION_KEY = "filters";
export const FILTERS_HEADING = "Filters";
export const NO_FILTER_COMPONENTS_TEXT = "No components";

export function nodeListTypeName(nodeId: string, setting: string): string {
    return `blueprint.node.${nodeId}.${setting}`;
}

export function nodeFlagsTypeName(nodeId: string): string {
    return `blueprint.node.${nodeId}.flags`;
}

function buildFlags(build: BlueprintDetailsBuild, parent: Entity, stored: BlueprintNode): Entity[] {
    const editor = build.canvas.editor, flags = flagSettingsOf(stored.type), typeName = nodeFlagsTypeName(stored.id);
    if (flags.length === 0) return [];
    const valueOf = (key: string): EditorFieldValue => editor.document?.nodes.find(node => node.id === stored.id)?.values[key] === true;
    for (const key of flags) build.refreshers.push(() => build.form.show(typeName, key, [valueOf(key)]));
    return detailsRows(build, parent, typeName, {
        typeName,
        fields: flags.map((key): EditorFieldDescription => ({key, kind: "boolean"})),
        valuesOf: key => [valueOf(key)],
        commitOf: field => async (_before, after) => typeof after[0] === "boolean" && setNodeFlag(editor, stored.id, field.key, after[0]) ? [after[0]] : undefined,
        endGesture: coalesceKey => editor.endGesture(coalesceKey),
    });
}

export function buildNodeFilters(build: BlueprintDetailsBuild, root: Entity, stored: BlueprintNode): Entity[] {
    const editor = build.canvas.editor, currentValues = () => editor.document?.nodes.find(node => node.id === stored.id)?.values ?? stored.values;
    const settings = listSettingsOf(stored.type);
    if (settings.length === 0 && flagSettingsOf(stored.type).length === 0) return [];
    return [buildSection(build, root, {key: FILTERS_SECTION_KEY, heading: FILTERS_HEADING, addOrNone: undefined}, content => [
        ...settings.flatMap(setting => buildListedNamesGroup(build, content, {
            key: setting,
            typeName: nodeListTypeName(stored.id, setting),
            heading: sentenceCaseOf(setting),
            placeholder: SEARCH_COMPONENTS_TEXT,
            emptyText: NO_FILTER_COMPONENTS_TEXT,
            names: nodeNamesListedIn(stored.values, setting),
            choices: () => listChoicesOf(graphPaletteOf(editor), stored.type, currentValues()),
            add: name => addNodeListedName(editor, stored.id, setting, name),
            remove: index => removeNodeListedName(editor, stored.id, setting, index),
        })),
        ...buildFlags(build, content, stored),
    ])];
}
