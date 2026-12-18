import type {Entity} from "@jsengine/engine/core";
import type {EditorFieldDescription} from "../../editorProtocol";
import {addListedName, BLUEPRINT_NAME_LISTS, removeListedName} from "../../model/blueprints";
import type {BlueprintDocument, BlueprintEditor, BlueprintNameList} from "../../model/blueprints";
import {detailsLine, detailsRowWithButton, detailsText} from "./blueprintDetailsBuild";
import type {BlueprintDetailsBuild} from "./blueprintDetailsBuild";
import {blueprintNamePickerDrawer} from "./blueprintNamePicker";
import type {PickerChoice} from "./pickerDrawer";

interface NameListLook {
    readonly heading: string;
    readonly placeholder: string;
    readonly emptyLabel: string;
}

export const NAME_LIST_LOOKS: Readonly<Record<BlueprintNameList, NameListLook>> = {
    requires: {heading: "Requires", placeholder: "Search components", emptyLabel: "Add a component"},
    after: {heading: "Runs after", placeholder: "Search systems", emptyLabel: "Add a system"},
    before: {heading: "Runs before", placeholder: "Search systems", emptyLabel: "Add a system"},
};
export const NOTHING_LISTED_TEXT = "None";
export const REMOVE_LISTED_TEXT = "Remove";
export const ADD_LISTED_KEY = "add";

const NO_NAME = "";
const NO_NAMES: readonly string[] = [];
const ADD_FIELD: EditorFieldDescription = {key: ADD_LISTED_KEY, kind: "string", nullable: false};

export function nameListTypeName(list: BlueprintNameList): string {
    return `blueprint.graph.${list}`;
}

function listedNamesOf(document: BlueprintDocument, list: BlueprintNameList): readonly string[] {
    return list === "requires" ? document.component.requires : document.settings[list];
}

function choicesOf(editor: BlueprintEditor, list: BlueprintNameList): readonly PickerChoice[] {
    const document = editor.document, report = editor.report;
    if (document === undefined) return [];
    const known = (list === "requires" ? report?.components : report?.systems) ?? NO_NAMES, listed = new Set(listedNamesOf(document, list));
    return known.filter(name => !listed.has(name)).map(name => ({label: name, value: name}));
}

function buildNameList(build: BlueprintDetailsBuild, root: Entity, document: BlueprintDocument, list: BlueprintNameList): Entity[] {
    const editor = build.canvas.editor, look = NAME_LIST_LOOKS[list], typeName = nameListTypeName(list), names = listedNamesOf(document, list);
    const parts = [detailsLine(build, root, `${list}Heading`, look.heading, build.look.note)];
    if (names.length === 0) parts.push(detailsText(build, root, `${list}None`, NOTHING_LISTED_TEXT, build.look.note));
    names.forEach((name, index) => parts.push(detailsRowWithButton(build, root, `${typeName}.${index}`, name, REMOVE_LISTED_TEXT, () => removeListedName(editor, list, index))));
    return [...parts, ...build.builder.rows(root, typeName, {
        typeName,
        fields: [ADD_FIELD],
        valuesOf: () => [NO_NAME],
        commitOf: () => async (_before, after) => {
            const name = after[0];
            if (typeof name === "string" && name !== NO_NAME) addListedName(editor, list, name);
            return undefined;
        },
        endGesture: coalesceKey => editor.endGesture(coalesceKey),
        drawerOf: (context, values) => blueprintNamePickerDrawer(context, {placeholder: look.placeholder, emptyLabel: look.emptyLabel, choices: () => choicesOf(editor, list)}, values),
    })];
}

export function buildNameLists(build: BlueprintDetailsBuild, root: Entity, document: BlueprintDocument): Entity[] {
    return BLUEPRINT_NAME_LISTS.flatMap(list => buildNameList(build, root, document, list));
}
