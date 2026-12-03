import type {Entity} from "@jsengine/engine/core";
import type {SceneJsonValue} from "@jsengine/engine/scene";
import {MIXED_VALUE_TEXT, UiButton, UiFoldout, UiLayout} from "@jsengine/engine/ui";
import type {EditorFieldValue, ListFieldDescription} from "../../editorProtocol";
import {listItemValues} from "../../model/compoundFieldShapes";
import {canMoveListItem, listCountText, listItemPath, MOVE_DOWN, MOVE_UP, sharedListLength, withAppendedListItem, withListItem, withMovedListItem, withoutListItem} from "../../model/compoundValues";
import type {MoveDirection} from "../../model/compoundValues";
import {CompoundDrawer} from "./compoundDrawer";
import {columnLayout, textOf} from "./dialogTree";
import {editorAppLookOf} from "./editorAppLook";
import type {DrawerPart} from "./compoundDrawer";
import {fillWidth, NO_EDIT, valuesEdit} from "./inspectorDrawer";
import type {DrawerContext, DrawerEdit, DrawerEvent, InspectorDrawer} from "./inspectorDrawer";
import {rowLayout} from "./inspectorFoldoutParts";
import {BUTTON_ENABLED, foldoutPathOf, partName, spawnNestedRow, textButtonParts} from "./nestedFieldRows";
import type {DrawerFactory} from "./nestedFieldRows";

export const ADD_ITEM_TEXT = "+";

type ListEdit = (value: EditorFieldValue) => SceneJsonValue;

const INDEX_LABEL_COLUMNS = 3;
const LISTS_OPEN_BY_DEFAULT = true;
const NO_ITEMS = 0;
const NO_PADDING_Y = 0;

interface ListFrame {
    readonly container: Entity;
    readonly add: Entity;
    readonly headerParts: readonly Entity[];
}

class ListDrawer extends CompoundDrawer {
    public constructor(parts: readonly DrawerPart[], private readonly edits: ReadonlyMap<Entity, ListEdit>, private readonly shownLength: number | undefined) {
        super(parts, [...edits.keys()]);
    }

    protected override showOwn(values: readonly EditorFieldValue[]): boolean {
        return sharedListLength(values) === this.shownLength;
    }

    protected override editedOwn(target: Entity, event: DrawerEvent, values: readonly EditorFieldValue[]): DrawerEdit | undefined {
        const edit = event === "click" ? this.edits.get(target) : undefined;
        return edit === undefined ? NO_EDIT : valuesEdit(values.map(edit));
    }
}

function itemPart(drawer: InspectorDrawer, index: number): DrawerPart {
    return {
        drawer,
        slice: values => listItemValues(values, index),
        wrap: (values, after) => values.map((value, entityIndex) => withListItem(value, index, after[entityIndex] ?? null)),
    };
}

function foldoutFrame(context: DrawerContext, path: string, values: readonly EditorFieldValue[]): ListFrame {
    const services = context.services;
    const foldoutWidget = Object.assign(new UiFoldout(), {open: services.foldoutOpen(path, LISTS_OPEN_BY_DEFAULT), label: listCountText(values, MIXED_VALUE_TEXT)});
    const foldout = context.spawn("list", [foldoutWidget, Object.assign(new UiLayout(), {direction: "column"}), fillWidth()]);
    services.trackFoldout(foldout, path);
    const trailing = foldoutWidget.trailing = services.spawnUnder(foldout, partName(path, "trailing"), [rowLayout(editorAppLookOf(context.world))]);
    const add = services.spawnUnder(trailing, partName(path, "add"), textButtonParts(ADD_ITEM_TEXT, BUTTON_ENABLED));
    services.adopt(trailing, [add]);
    return {container: foldout, add, headerParts: [trailing]};
}

function headerFrame(context: DrawerContext, path: string, values: readonly EditorFieldValue[], addText: string): ListFrame {
    const services = context.services, look = editorAppLookOf(context.world);
    const container = context.spawn("list", [columnLayout(look.inspector.rowGap), fillWidth()]);
    const header = services.spawnUnder(container, partName(path, "header"), [rowLayout(look), fillWidth()]);
    const count = services.spawnUnder(header, partName(path, "count"), [textOf(listCountText(values, MIXED_VALUE_TEXT), look.note), fillWidth()]);
    const addButton = Object.assign(new UiButton(), {paddingX: look.inspector.pickPaddingX, paddingY: NO_PADDING_Y});
    const add = services.spawnUnder(header, partName(path, "add"), [addButton, textOf(addText)]);
    services.adopt(header, [count, add]);
    return {container, add, headerParts: [header]};
}

export function listDrawer(context: DrawerContext, list: ListFieldDescription, values: readonly EditorFieldValue[], create: DrawerFactory): InspectorDrawer {
    const services = context.services, look = editorAppLookOf(context.world), glyphs = look.glyphs;
    const path = foldoutPathOf(context);
    const length = sharedListLength(values);
    const addText = look.listAddTextOrNone;
    const {container, add, headerParts} = addText === undefined ? foldoutFrame(context, path, values) : headerFrame(context, path, values, addText);
    const edits = new Map<Entity, ListEdit>([[add, value => withAppendedListItem(value, list.elementDefault)]]);
    const parts: DrawerPart[] = [];
    const rows = Array.from({length: length ?? NO_ITEMS}, (_, index) => {
        const name = `${path}[${index}]`;
        const field = {...list.element, key: listItemPath(context.field.key, index)};
        const nested = spawnNestedRow(context, {under: container, name, label: String(index), labelColumns: INDEX_LABEL_COLUMNS, field, layout: rowLayout(editorAppLookOf(context.world))}, listItemValues(values, index), create);
        const moves: readonly [string, string, MoveDirection][] = [[glyphs.moveUp, "up", MOVE_UP], [glyphs.moveDown, "down", MOVE_DOWN]];
        for (const [text, buttonName, direction] of moves) {
            const button = services.spawnUnder(nested.row, partName(name, buttonName), textButtonParts(text, !canMoveListItem(length ?? NO_ITEMS, index, direction)));
            nested.items.push(button);
            edits.set(button, value => withMovedListItem(value, index, direction));
        }
        const remove = services.spawnUnder(nested.row, partName(name, "remove"), textButtonParts(glyphs.removeItem, BUTTON_ENABLED));
        nested.items.push(remove);
        edits.set(remove, value => withoutListItem(value, index));
        services.adopt(nested.row, nested.items);
        parts.push(itemPart(nested.drawer, index));
        return nested.row;
    });
    services.adopt(container, [...headerParts, ...rows]);
    return new ListDrawer(parts, edits, length);
}
