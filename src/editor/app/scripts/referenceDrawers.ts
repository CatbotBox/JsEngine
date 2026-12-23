import {EASE_CURVE_ASSET_TYPE_NAME} from "@jsengine/engine/animation";
import {AUDIO_CLIP_ASSET_TYPE_NAME} from "@jsengine/engine/audio";
import type {Entity} from "@jsengine/engine/core";
import {MIXED_VALUE_TEXT, UI_DROP_ZONE_MODES, UiDropTarget} from "@jsengine/engine/ui";
import type {SceneJsonValue} from "@jsengine/engine/scene";
import type {AssetFieldDescription, EditorFieldValue} from "../../editorProtocol";
import {matchesFileSuffix} from "../../model/assetChoices";
import type {DragPayload} from "../../model/editorWorkspace";
import {areEditableInlineValues, assetText, entityLabel} from "../../model/fieldValueText";
import {assetFieldChoices, entityFieldChoices, NO_REFERENCE_LABEL} from "../../model/referenceChoices";
import {audioClipDrawer} from "./audioClipDrawer";
import {shownChoiceOf} from "./choiceDrawers";
import {curveDrawer} from "./curveDrawer";
import {dataAssetDrawer} from "./dataAssetDrawer";
import {editorAppLookOf} from "./editorAppLook";
import {entityPickDrawer} from "./entityPickDrawer";
import {HIERARCHY_DRAG_KIND} from "./hierarchyDropTargets";
import {PROJECT_ASSET_DRAG_KIND} from "./projectAssetDragKind";
import {ASSET_PICKER_LOOKS, inlineAssetDrawer} from "./inlineAssetDrawer";
import type {AssetPickerLook} from "./inlineAssetDrawer";
import {fieldButton, fillWidth, plainButton} from "./inspectorDrawer";
import {noOutline} from "./windowBoxPaints";
import type {DrawerContext, InspectorDrawer} from "./inspectorDrawer";
import type {DrawerFactory} from "./nestedFieldRows";
import {pickerDrawer} from "./pickerDrawer";
import type {PickerChoice} from "./pickerDrawer";

export const ENTITY_SEARCH_PLACEHOLDER = "Search entities";
export const ASSET_SEARCH_PLACEHOLDER = "Search files";
export const EDITABLE_INLINE_TEXT = "(inline)";

const NO_TEXT = "";
const ENTITY_DETAIL_PREFIX = "#";
const DROPPED_ENTITY_COUNT = 1;

export function shownLabelOf(values: readonly EditorFieldValue[], labelOf: (value: EditorFieldValue) => string): string {
    const shown = shownChoiceOf(values);
    if (shown.mixed) return MIXED_VALUE_TEXT;
    return shown.value === undefined ? NO_TEXT : labelOf(shown.value);
}

function sharedValueOrNone(values: readonly EditorFieldValue[]): EditorFieldValue | undefined {
    const shown = shownChoiceOf(values);
    return shown.mixed ? undefined : shown.value;
}

function entityChoiceDetail(choice: PickerChoice): PickerChoice {
    return typeof choice.value === "number" ? {...choice, detail: ENTITY_DETAIL_PREFIX + choice.value} : choice;
}

export function entityDrawer(context: DrawerContext, nullable: boolean, values: readonly EditorFieldValue[]): InspectorDrawer {
    const labelOfValue = (value: EditorFieldValue): string => typeof value === "number" ? entityLabel(value as Entity, context.entityName(value as Entity) ?? null) : NO_REFERENCE_LABEL;
    const dropTarget = Object.assign(new UiDropTarget(), {accepts: [HIERARCHY_DRAG_KIND], zones: UI_DROP_ZONE_MODES.onto});
    return entityPickDrawer(context, pickerDrawer(context, {
        placeholder: ENTITY_SEARCH_PLACEHOLDER,
        chevronColorOrNone: editorAppLookOf(context.world).chevronColorOrNone,
        labelOf: shown => shownLabelOf(shown, labelOfValue),
        choices: shown => Promise.resolve(entityFieldChoices(context.services.entityChoices(), nullable, sharedValueOrNone(shown)).map(entityChoiceDetail)),
        droppedValue: drag => drag.kind === "entities" && drag.entities.length === DROPPED_ENTITY_COUNT ? drag.entities[0] : undefined,
    }, values, "entity", [fieldButton(context.world), fillWidth(), dropTarget]));
}

export function droppedAssetPath(drag: DragPayload, suffixes: readonly string[] | undefined): SceneJsonValue | undefined {
    return drag.kind === "asset" && suffixes !== undefined && matchesFileSuffix(drag.path, suffixes) ? {path: drag.path} : undefined;
}

function assetPickerDrawer(context: DrawerContext, asset: AssetFieldDescription, values: readonly EditorFieldValue[], look: AssetPickerLook = ASSET_PICKER_LOOKS.field): InspectorDrawer {
    const assetDropTarget = Object.assign(new UiDropTarget(), {accepts: [PROJECT_ASSET_DRAG_KIND], zones: UI_DROP_ZONE_MODES.onto});
    const editableStruct = asset.editableStruct;
    const labelOfValue = (value: EditorFieldValue): string => {
        if (value === null) return NO_REFERENCE_LABEL;
        return editableStruct !== undefined && areEditableInlineValues([value], editableStruct) ? EDITABLE_INLINE_TEXT : assetText(value);
    };
    const plain = look === ASSET_PICKER_LOOKS.plain;
    const appLook = editorAppLookOf(context.world), surface = appLook.roles.panel;
    const plainText = Object.assign(plainButton(), {foreground: appLook.note, background: surface, hoveredBackground: surface, pressedBackground: surface});
    const plainLook = [plainText, noOutline(), assetDropTarget];
    return pickerDrawer(context, {
        placeholder: ASSET_SEARCH_PLACEHOLDER,
        labelOf: shown => shownLabelOf(shown, labelOfValue),
        choices: async () => assetFieldChoices(await context.services.assetChoices(asset.assetType)),
        droppedValue: drag => droppedAssetPath(drag, context.services.assetFileSuffixes(asset.assetType)),
    }, values, "asset", plain ? plainLook : [fieldButton(context.world), fillWidth(), assetDropTarget]);
}

export function assetDrawer(context: DrawerContext, asset: AssetFieldDescription, values: readonly EditorFieldValue[], create: DrawerFactory): InspectorDrawer {
    if (context.services.isDataAssetType(asset.assetType)) return dataAssetDrawer(context, asset.assetType, assetPickerDrawer(context, asset, values), values);
    if (asset.assetType === EASE_CURVE_ASSET_TYPE_NAME) return curveDrawer(context, pickerContext => assetPickerDrawer(pickerContext, asset, values), values);
    if (asset.assetType === AUDIO_CLIP_ASSET_TYPE_NAME) return audioClipDrawer(context, assetPickerDrawer(context, asset, values), values);
    if (asset.editableStruct === undefined && context.services.extractInlineImageOrNone === undefined) return assetPickerDrawer(context, asset, values);
    return inlineAssetDrawer(context, asset.editableStruct, (pickerContext, look) => assetPickerDrawer(pickerContext, asset, values, look), values, create);
}
