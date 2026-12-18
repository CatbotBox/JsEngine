import type {Entity} from "@jsengine/engine/core";
import type {EditorFieldDescription} from "../../editorProtocol";
import {addListedName, BLUEPRINT_NAME_LISTS, NAME_LIST_LABELS, removeListedName} from "../../model/blueprints";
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

export interface ListedNamesSource extends NameListLook {
    readonly key: string;
    readonly typeName: string;
    readonly names: readonly string[];

    choices(): readonly string[];

    add(name: string): void;

    remove(index: number): void;
}

export const NAME_LIST_LOOKS: Readonly<Record<BlueprintNameList, NameListLook>> = {
    requires: {heading: NAME_LIST_LABELS.requires.heading, placeholder: "Search components", emptyLabel: "Add a component"},
    after: {heading: NAME_LIST_LABELS.after.heading, placeholder: "Search systems", emptyLabel: "Add a system"},
    before: {heading: NAME_LIST_LABELS.before.heading, placeholder: "Search systems", emptyLabel: "Add a system"},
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

function choicesOf(editor: BlueprintEditor, list: BlueprintNameList): readonly string[] {
    const document = editor.document, report = editor.report;
    if (document === undefined) return NO_NAMES;
    const known = (list === "requires" ? report?.components : report?.systems) ?? NO_NAMES, listed = new Set(listedNamesOf(document, list));
    return known.filter(name => !listed.has(name));
}

export function buildListedNames(build: BlueprintDetailsBuild, root: Entity, source: ListedNamesSource): Entity[] {
    const {key, typeName, names} = source, editor = build.canvas.editor;
    const parts = [detailsLine(build, root, `${key}Heading`, source.heading, build.look.note)];
    if (names.length === 0) parts.push(detailsText(build, root, `${key}None`, NOTHING_LISTED_TEXT, build.look.note));
    names.forEach((name, index) => parts.push(detailsRowWithButton(build, root, `${typeName}.${index}`, name, REMOVE_LISTED_TEXT, () => source.remove(index))));
    const choices = (): readonly PickerChoice[] => source.choices().map(name => ({label: name, value: name}));
    return [...parts, ...build.builder.rows(root, typeName, {
        typeName,
        fields: [ADD_FIELD],
        valuesOf: () => [NO_NAME],
        commitOf: () => async (_before, after) => {
            const name = after[0];
            if (typeof name === "string" && name !== NO_NAME) source.add(name);
            return undefined;
        },
        endGesture: coalesceKey => editor.endGesture(coalesceKey),
        drawerOf: (context, values) => blueprintNamePickerDrawer(context, {placeholder: source.placeholder, emptyLabel: source.emptyLabel, choices}, values),
    })];
}

export function buildNameLists(build: BlueprintDetailsBuild, root: Entity, document: BlueprintDocument): Entity[] {
    const editor = build.canvas.editor;
    return BLUEPRINT_NAME_LISTS.flatMap(list => buildListedNames(build, root, {
        ...NAME_LIST_LOOKS[list],
        key: list,
        typeName: nameListTypeName(list),
        names: listedNamesOf(document, list),
        choices: () => choicesOf(editor, list),
        add: name => addListedName(editor, list, name),
        remove: index => removeListedName(editor, list, index),
    }));
}
