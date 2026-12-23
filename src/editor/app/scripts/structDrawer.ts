import {NULL_ENTITY} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import type {SceneJsonValue} from "@jsengine/engine/scene";
import {UiFoldout, UiLayout, UiText, UiToggle} from "@jsengine/engine/ui";
import type {EditorFieldValue, StructFieldDescription} from "../../editorProtocol";
import {allNull, structMemberValues} from "../../model/compoundFieldShapes";
import {isListItemPath, structMemberPath, UNNAMED_STRUCT_TEXT, withStructMember} from "../../model/compoundValues";
import {flagStateOf, isNullValue, NONE_FLAG_TEXT} from "../../model/numberFieldFlags";
import {CompoundDrawer} from "./compoundDrawer";
import type {DrawerPart} from "./compoundDrawer";
import {fillWidth, NO_EDIT, plainButton, sameValueForAll, valuesEdit, widgetOf} from "./inspectorDrawer";
import type {DrawerContext, DrawerEdit, DrawerEvent, InspectorDrawer} from "./inspectorDrawer";
import {editorAppLookOf} from "./editorAppLook";
import {fieldLabelParts, fieldRowLayout, NO_FIELDS_TEXT, rowLayout} from "./inspectorFoldoutParts";
import {foldoutPathOf, partName, spawnNestedRow} from "./nestedFieldRows";
import type {DrawerFactory} from "./nestedFieldRows";

const EMPTY_STRUCT: SceneJsonValue = {};
const NO_TOGGLE: readonly Entity[] = [];

class StructDrawer extends CompoundDrawer {
    public constructor(parts: readonly DrawerPart[], private readonly context: DrawerContext, private readonly noneToggle: Entity, private readonly presentDefault: SceneJsonValue, private readonly builtNull: boolean) {
        super(parts, noneToggle === NULL_ENTITY ? NO_TOGGLE : [noneToggle]);
    }

    protected override showOwn(values: readonly EditorFieldValue[]): boolean {
        const toggle = widgetOf(this.context.world, this.noneToggle, UiToggle);
        if (toggle !== undefined) Object.assign(toggle, flagStateOf(values, isNullValue));
        return allNull(values) === this.builtNull;
    }

    protected override editedOwn(target: Entity, event: DrawerEvent, values: readonly EditorFieldValue[]): DrawerEdit | undefined {
        const toggle = target === this.noneToggle && event === "change" ? widgetOf(this.context.world, this.noneToggle, UiToggle) : undefined;
        return toggle === undefined ? NO_EDIT : valuesEdit(sameValueForAll(values, toggle.on ? null : this.presentDefault));
    }
}

function memberPart(drawer: InspectorDrawer, key: string): DrawerPart {
    return {
        drawer,
        slice: values => structMemberValues(values, key),
        wrap: (values, after) => values.map((value, entityIndex) => withStructMember(value, key, after[entityIndex] ?? null)),
    };
}

export function structDrawer(context: DrawerContext, struct: StructFieldDescription, values: readonly EditorFieldValue[], create: DrawerFactory): InspectorDrawer {
    const services = context.services, look = editorAppLookOf(context.world);
    const path = foldoutPathOf(context);
    const foldoutWidget = Object.assign(new UiFoldout(), {open: services.foldoutOpen(path, !isListItemPath(context.field.key)), label: struct.typeName ?? UNNAMED_STRUCT_TEXT});
    const foldout = context.spawn("struct", [foldoutWidget, Object.assign(new UiLayout(), {direction: "column"}), fillWidth()]);
    services.trackFoldout(foldout, path);
    const children: Entity[] = [];
    let noneToggle: Entity = NULL_ENTITY;
    if (struct.nullable === true) {
        const trailing = foldoutWidget.trailing = services.spawnUnder(foldout, partName(path, "trailing"), [rowLayout(look)]);
        noneToggle = services.spawnUnder(trailing, partName(path, "none"), [Object.assign(new UiToggle(), flagStateOf(values, isNullValue)), plainButton(), Object.assign(new UiText(), {text: NONE_FLAG_TEXT})]);
        services.adopt(trailing, [noneToggle]);
        children.push(trailing);
    }
    const builtNull = allNull(values);
    const parts = builtNull ? [] : struct.fields.map(member => {
        const field = {...member, key: structMemberPath(context.field.key, member.key)};
        const nested = spawnNestedRow(context, {under: foldout, name: `${path}.${member.key}`, label: member.key, labelColumns: look.inspector.labelColumns, field, layout: fieldRowLayout(context.world, field)}, structMemberValues(values, member.key), create);
        services.adopt(nested.row, nested.items);
        children.push(nested.row);
        return memberPart(nested.drawer, member.key);
    });
    if (!builtNull && struct.fields.length === 0) children.push(services.spawnUnder(foldout, partName(path, "empty"), fieldLabelParts(NO_FIELDS_TEXT, look.inspector.labelColumns)));
    services.adopt(foldout, children);
    return new StructDrawer(parts, context, noneToggle, struct.presentDefault ?? EMPTY_STRUCT, builtNull);
}
