import {commandBufferOf} from "@jsengine/engine/core";
import type {Entity, World} from "@jsengine/engine/core";
import type {TextColor} from "@jsengine/engine/rendering";
import type {SceneJsonValue} from "@jsengine/engine/scene";
import {Children} from "@jsengine/engine/translation";
import {UiText} from "@jsengine/engine/ui";
import type {DataAssetDraft} from "../../model/dataAssetDrafts";
import type {DataAssetsPanel} from "../../model/dataAssetsPanel";
import {dataAssetDetailsOf} from "../../model/dataAssetsPanelView";
import type {DataAssetDetailsView} from "../../model/dataAssetsPanelView";
import {columnLayout, rowLayout, textOf} from "./dialogTree";
import type {EditorAppDataAssetsPanel} from "./dataAssetsPanelState";
import {editorAppLookOf} from "./editorAppLook";
import {FieldFormBuilder} from "./fieldFormBuilder";
import {destroyUiTrees} from "./uiTrees";

const DETAILS_GAP = 0;
const HEADER_GAP = 2;
const WORD_WRAP = "word";
const KEY_SEPARATOR = "|";

function detailsKeyOf(view: DataAssetDetailsView): string {
    switch (view.kind) {
        case "message":
            return [view.kind, view.text, String(view.warning)].join(KEY_SEPARATOR);
        case "unregistered":
            return [view.kind, view.draft.path, view.text].join(KEY_SEPARATOR);
        case "fields":
            return [view.kind, view.draft.path, view.editableKey, ...view.warnings].join(KEY_SEPARATOR);
    }
}

function wrappedTextOf(text: string, foreground: TextColor): UiText {
    return Object.assign(new UiText(), {text, foreground, wrap: WORD_WRAP});
}

export function showDataAssetDetails(world: World, state: EditorAppDataAssetsPanel, panel: DataAssetsPanel, container: Entity): boolean {
    const view = dataAssetDetailsOf(panel);
    const key = detailsKeyOf(view);
    const description = view.kind === "fields" ? view.description : undefined;
    if (key === state.detailsKey && description === state.detailsDescription) {
        if (view.kind === "fields") for (const field of view.editable) state.form.show(view.draft.type, field.key, [view.draft.fields[field.key] ?? null]);
        return true;
    }
    if (state.form.editing) return false;
    const buffer = commandBufferOf(world);
    destroyUiTrees(world, buffer, state.details);
    state.forgetDetails();
    state.detailsKey = key;
    state.detailsDescription = description;
    const builder = new FieldFormBuilder(world, buffer, panel.workspace, state.form);
    const look = editorAppLookOf(world);
    const root = builder.child(container, "dataAssets.details", [columnLayout(DETAILS_GAP)]);
    const parts: Entity[] = [];
    const header = (draft: DataAssetDraft): void => {
        const row = builder.child(root, "dataAssets.header", [rowLayout(HEADER_GAP)]);
        buffer.addComponents(row, [new Children(builder.child(row, "dataAssets.type", [textOf(draft.type)]), builder.child(row, "dataAssets.path", [textOf(draft.path, look.note)]))]);
        parts.push(row);
    };
    if (view.kind === "message") parts.push(builder.child(root, "dataAssets.message", [wrappedTextOf(view.text, view.warning ? look.warning : look.note)]));
    else header(view.draft);
    if (view.kind === "unregistered") parts.push(builder.child(root, "dataAssets.warning", [wrappedTextOf(view.text, look.warning)]));
    if (view.kind === "fields") {
        const {draft} = view;
        view.warnings.forEach((text, index) => parts.push(builder.child(root, `dataAssets.warning${index}`, [wrappedTextOf(text, look.warning)])));
        parts.push(...builder.rows(root, `dataAssets.${draft.type}`, {
            typeName: draft.type,
            fields: view.editable,
            valuesOf: fieldKey => [draft.fields[fieldKey] ?? null],
            commitOf: field => async (_before, after) => {
                const value = after[0] as SceneJsonValue | undefined;
                return value !== undefined && panel.editField(draft.path, field.key, value) ? [value] : undefined;
            },
        }));
    }
    buffer.addComponents(root, [new Children(...parts)]);
    state.details = [root];
    return true;
}
