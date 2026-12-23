import type {EditorFieldDescription, EditorResourceDescription} from "../editorProtocol";
import {describeFieldChanges, groupDataAssetsByType, hasFieldChanges, isDraftDirty} from "./dataAssetDrafts";
import type {DataAssetDraft, DataAssetListing} from "./dataAssetDrafts";
import {unregisteredTypeText} from "./dataAssetsPanel";
import type {DataAssetsPanel} from "./dataAssetsPanel";
import {baseNameOf, parentFolderOf} from "./projectFiles";
import {editableFieldsOf} from "./schemaFieldMatches";

export interface DataAssetItemView {
    readonly path: string;
    readonly name: string;
    readonly folder: string;
    readonly dirty: boolean;
    readonly selected: boolean;
}

export interface DataAssetGroupView {
    readonly label: string;
    readonly unregisteredTitle: string | undefined;
    readonly items: readonly DataAssetItemView[];
}

export type DataAssetDetailsView =
    | {readonly kind: "message", readonly text: string, readonly warning: boolean}
    | {readonly kind: "unregistered", readonly draft: DataAssetDraft, readonly text: string}
    | {readonly kind: "fields", readonly draft: DataAssetDraft, readonly description: EditorResourceDescription, readonly editable: readonly EditorFieldDescription[], readonly editableKey: string, readonly warnings: readonly string[]};

export interface DataAssetsToolbarView {
    readonly saveEnabled: boolean;
    readonly revertEnabled: boolean;
    readonly note: string;
}

export const DATA_ASSET_DIRTY_MARKER = " *";
export const SAVE_DATA_ASSET_TEXT = "Save";
export const SAVE_DATA_ASSET_TITLE = "Write the selected data asset to its file (Ctrl+S while this panel has focus)";
export const REVERT_DATA_ASSET_TEXT = "Revert";
export const REVERT_DATA_ASSET_TITLE = "Discard your edits and load the file again";
export const REFRESH_DATA_ASSETS_TEXT = "Refresh";
export const REFRESH_DATA_ASSETS_TITLE = "List the project's data assets again";

const NOTHING_SELECTED_TEXT = "Select a data asset in the list. Create one from the Project panel: right-click a folder, then Create > Data Asset.";
const NO_DATA_ASSETS_TEXT = "No *.asset.json files in the project yet.";
const LOADING_TEXT = "Loading…";
const UNREADABLE_GROUP_TEXT = "Not a data asset";
const CHANGED_ON_DISK_TEXT = "The file changed on disk since you started editing it: Save overwrites it, Revert loads the new version.";
const KEY_LIST_SEPARATOR = "|";
const NO_NOTE = "";
const NO_WARNING = false;
const WARNING = true;

function pendingBuildText(type: string): string {
    return `${type} is generated from this file's schema; its values can be edited here once the game code has rebuilt.`;
}

function draftIsDirty(panel: DataAssetsPanel, path: string): boolean {
    const draft = panel.openDrafts.get(path);
    return draft !== undefined && isDraftDirty(draft);
}

export function dataAssetGroupsOf(panel: DataAssetsPanel): DataAssetGroupView[] {
    const listed = new Map<string, DataAssetListing>(panel.listings.map(listing => [listing.path, listing]));
    for (const [path, draft] of panel.openDrafts) {
        if (!listed.has(path)) listed.set(path, {path, type: draft.type});
    }
    const schemas = panel.workspace.resourceSchemas;
    return groupDataAssetsByType([...listed.values()]).map(group => ({
        label: group.type ?? UNREADABLE_GROUP_TEXT,
        unregisteredTitle: group.type !== undefined && !schemas.has(group.type) ? unregisteredTypeText(group.type) : undefined,
        items: group.paths.map(path => {
            const dirty = draftIsDirty(panel, path);
            return {path, name: `${baseNameOf(path)}${dirty ? DATA_ASSET_DIRTY_MARKER : ""}`, folder: parentFolderOf(path), dirty, selected: path === panel.selectedPath};
        }),
    }));
}

export function dataAssetsEmptyText(panel: DataAssetsPanel): string {
    return panel.listingStale ? LOADING_TEXT : NO_DATA_ASSETS_TEXT;
}

export function dataAssetDetailsOf(panel: DataAssetsPanel): DataAssetDetailsView {
    const path = panel.selectedPath;
    if (path === undefined) return {kind: "message", text: NOTHING_SELECTED_TEXT, warning: NO_WARNING};
    const problem = panel.problemOf(path);
    const draft = panel.openDrafts.get(path);
    if (problem !== undefined) return {kind: "message", text: problem, warning: WARNING};
    if (draft === undefined) return {kind: "message", text: LOADING_TEXT, warning: NO_WARNING};
    const description = panel.workspace.resourceSchemas.get(draft.type);
    if (description === undefined) return {kind: "unregistered", draft, text: draft.schema === undefined ? unregisteredTypeText(draft.type) : pendingBuildText(draft.type)};
    const editable = editableFieldsOf(draft, description);
    const warnings: string[] = [];
    if (hasFieldChanges(draft.changes)) warnings.push(describeFieldChanges(draft.type, draft.changes));
    if (panel.isChangedOnDisk(path)) warnings.push(CHANGED_ON_DISK_TEXT);
    return {kind: "fields", draft, description, editable, editableKey: editable.map(field => field.key).join(KEY_LIST_SEPARATOR), warnings};
}

export const CLOSED_DATA_ASSETS_TOOLBAR: DataAssetsToolbarView = {saveEnabled: false, revertEnabled: false, note: NO_NOTE};

export function dataAssetsToolbarOf(panel: DataAssetsPanel): DataAssetsToolbarView {
    const path = panel.selectedPath;
    const draft = path === undefined ? undefined : panel.openDrafts.get(path);
    const changedOnDisk = path !== undefined && panel.isChangedOnDisk(path);
    const registered = draft !== undefined && panel.workspace.resourceSchemas.has(draft.type);
    const dirty = draft !== undefined && isDraftDirty(draft);
    return {
        saveEnabled: registered && (dirty || hasFieldChanges(draft.changes) || changedOnDisk),
        revertEnabled: dirty || changedOnDisk,
        note: path === undefined ? NO_NOTE : `${path}${dirty ? DATA_ASSET_DIRTY_MARKER : ""}`,
    };
}
