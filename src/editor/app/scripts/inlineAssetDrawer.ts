import {NULL_ENTITY} from "@jsengine/engine/core";
import type {Component, Entity} from "@jsengine/engine/core";
import {UiButton} from "@jsengine/engine/ui";
import type {EditorFieldValue, StructFieldDescription} from "../../editorProtocol";
import {areEditableInlineValues} from "../../model/fieldValueText";
import {imageFileFormatOf} from "../../model/imageExtraction";
import {shownChoiceOf} from "./choiceDrawers";
import {CompoundDrawer, WHOLE_VALUE_PART} from "./compoundDrawer";
import type {DrawerPart} from "./compoundDrawer";
import {columnLayout, showEnabled, textOf} from "./dialogTree";
import {editorAppLookOf} from "./editorAppLook";
import {fillWidth, NO_EDIT} from "./inspectorDrawer";
import type {DrawerContext, DrawerEdit, DrawerEvent, InspectorDrawer} from "./inspectorDrawer";
import {rowLayout} from "./inspectorFoldoutParts";
import {foldoutPathOf, partName} from "./nestedFieldRows";
import type {DrawerFactory} from "./nestedFieldRows";
import {structDrawer} from "./structDrawer";

export const EXTRACT_IMAGE_TEXT = "Extract…";

const NO_OWN_WIDGETS: readonly Entity[] = [];
const CONTROLS_PART = "controls";
const EXTRACT_PART = "extract";

class InlineAssetDrawer extends CompoundDrawer {
    public constructor(parts: readonly DrawerPart[], private readonly context: DrawerContext, private readonly extract: Entity, private readonly builtInline: boolean,
                       private readonly inlineStructOrNone: StructFieldDescription | undefined) {
        super(parts, extract === NULL_ENTITY ? NO_OWN_WIDGETS : [extract]);
    }

    public override get widgets(): readonly Entity[] {
        return [...this.parts.flatMap(part => part.drawer.widgets), ...this.own];
    }

    protected override showOwn(values: readonly EditorFieldValue[]): boolean {
        if (this.extract !== NULL_ENTITY) showEnabled(this.context.world, this.extract, isExtractable(values));
        return isEditableInline(values, this.inlineStructOrNone) === this.builtInline;
    }

    protected override editedOwn(target: Entity, event: DrawerEvent): DrawerEdit | undefined {
        if (target === this.extract && event === "click") this.context.services.extractInlineImageOrNone?.(this.context.inspected);
        return NO_EDIT;
    }
}

function isExtractable(values: readonly EditorFieldValue[]): boolean {
    const shown = shownChoiceOf(values);
    return !shown.mixed && shown.value !== undefined && imageFileFormatOf(shown.value) !== undefined;
}

function isEditableInline(values: readonly EditorFieldValue[], inlineStructOrNone: StructFieldDescription | undefined): boolean {
    return inlineStructOrNone !== undefined && areEditableInlineValues(values, inlineStructOrNone);
}

function spawningUnder(context: DrawerContext, parent: Entity, path: string, spawned: Entity[]): DrawerContext {
    return {
        ...context,
        spawn: (widgetName: string, components: readonly Component[]) => {
            const widget = context.services.spawnUnder(parent, partName(path, widgetName), components);
            spawned.push(widget);
            return widget;
        },
    };
}

function wholeValuePart(drawer: InspectorDrawer): DrawerPart {
    return {drawer, ...WHOLE_VALUE_PART};
}

export function inlineAssetDrawer(context: DrawerContext, inlineStructOrNone: StructFieldDescription | undefined, picker: (context: DrawerContext) => InspectorDrawer,
                                  values: readonly EditorFieldValue[], create: DrawerFactory): InspectorDrawer {
    const services = context.services, look = editorAppLookOf(context.world), path = foldoutPathOf(context);
    const block = context.spawn("asset", [columnLayout(look.inspector.rowGap), fillWidth()]);
    const blockItems: Entity[] = [], controlItems: Entity[] = [];
    const controls = services.spawnUnder(block, partName(path, CONTROLS_PART), [rowLayout(look), fillWidth()]);
    blockItems.push(controls);
    const inControls = spawningUnder(context, controls, partName(path, CONTROLS_PART), controlItems);
    const parts = [wholeValuePart(picker(inControls))];
    const extract = services.extractInlineImageOrNone === undefined ? NULL_ENTITY : inControls.spawn(EXTRACT_PART, [new UiButton(), textOf(EXTRACT_IMAGE_TEXT)]);
    services.adopt(controls, controlItems);
    const builtInline = isEditableInline(values, inlineStructOrNone);
    if (builtInline && inlineStructOrNone !== undefined) {
        const inBlock = spawningUnder({...context, field: {...inlineStructOrNone, key: context.field.key}}, block, path, blockItems);
        parts.push(wholeValuePart(structDrawer(inBlock, inlineStructOrNone, values, create)));
    }
    services.adopt(block, blockItems);
    return new InlineAssetDrawer(parts, context, extract, builtInline, inlineStructOrNone);
}
