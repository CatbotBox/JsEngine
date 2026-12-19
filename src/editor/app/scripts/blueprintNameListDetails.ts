import type {Entity} from "@jsengine/engine/core";
import {addListedName, listedNamesOf, NAME_LIST_LABELS, nameListChoicesOf, removeListedName} from "../../model/blueprints";
import type {BlueprintDocument, BlueprintNameList} from "../../model/blueprints";
import type {BlueprintDetailsBuild} from "./blueprintDetailsBuild";
import {buildListHeading, buildListItems, buildSection} from "./blueprintDetailsSections";
import type {DetailsListItem, DetailsSectionAdd} from "./blueprintDetailsSections";

export interface ListedNamesSource {
    readonly key: string;
    readonly typeName: string;
    readonly heading: string;
    readonly placeholder: string;
    readonly emptyText: string;
    readonly names: readonly string[];

    choices(): readonly string[];

    add(name: string): void;

    remove(index: number): void;
}

interface NameListLook {
    readonly placeholder: string;
    readonly emptyText: string;
}

export const REQUIRES_SECTION_KEY = "requires";
export const ORDER_SECTION_KEY = "order";
export const ORDER_HEADING = "Order";
export const SEARCH_COMPONENTS_TEXT = "Search components";
export const NAME_LIST_LOOKS: Readonly<Record<BlueprintNameList, NameListLook>> = {
    requires: {placeholder: SEARCH_COMPONENTS_TEXT, emptyText: "No components required"},
    after: {placeholder: "Search systems", emptyText: "No systems"},
    before: {placeholder: "Search systems", emptyText: "No systems"},
};

const ORDER_LISTS: readonly BlueprintNameList[] = ["after", "before"];
const NO_NAMES: readonly string[] = [];

export function nameListTypeName(list: BlueprintNameList): string {
    return `blueprint.graph.${list}`;
}

export function listedNamesAdd(source: ListedNamesSource): DetailsSectionAdd {
    return {kind: "pick", typeName: source.typeName, placeholder: source.placeholder, choices: () => source.choices(), add: name => source.add(name)};
}

function listedItemsOf(source: ListedNamesSource): readonly DetailsListItem[] {
    return source.names.map((name, index) => ({name: `${source.typeName}.${index}`, text: name, remove: () => source.remove(index)}));
}

export function buildListedNames(build: BlueprintDetailsBuild, parent: Entity, source: ListedNamesSource): Entity {
    return buildSection(build, parent, {key: source.key, heading: source.heading, addOrNone: listedNamesAdd(source)},
        content => buildListItems(build, content, source.typeName, listedItemsOf(source), source.emptyText));
}

export function buildListedNamesGroup(build: BlueprintDetailsBuild, parent: Entity, source: ListedNamesSource): Entity[] {
    return [buildListHeading(build, parent, source.typeName, source.heading, listedNamesAdd(source)), ...buildListItems(build, parent, source.typeName, listedItemsOf(source), source.emptyText)];
}

function graphListSource(build: BlueprintDetailsBuild, document: BlueprintDocument, list: BlueprintNameList): ListedNamesSource {
    const editor = build.canvas.editor;
    return {
        ...NAME_LIST_LOOKS[list],
        key: list,
        typeName: nameListTypeName(list),
        heading: NAME_LIST_LABELS[list].heading,
        names: listedNamesOf(document, list),
        choices: () => editor.document === undefined ? NO_NAMES : nameListChoicesOf(editor.document, list, editor.report),
        add: name => addListedName(editor, list, name),
        remove: index => removeListedName(editor, list, index),
    };
}

export function buildNameLists(build: BlueprintDetailsBuild, root: Entity, document: BlueprintDocument): Entity[] {
    const requires = buildListedNames(build, root, {...graphListSource(build, document, "requires"), key: REQUIRES_SECTION_KEY});
    const order = buildSection(build, root, {key: ORDER_SECTION_KEY, heading: ORDER_HEADING, addOrNone: undefined},
        content => ORDER_LISTS.flatMap(list => buildListedNamesGroup(build, content, graphListSource(build, document, list))));
    return [requires, order];
}
