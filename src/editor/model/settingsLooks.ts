import type {EditorMode} from "../editorProtocol";
import {ENTITY_LIST_POLL_INTERVAL_MS, SELECTED_ENTITY_PLAY_POLL_INTERVAL_MS} from "./editorRefresh";

export interface ResourceLook {
    readonly source: string;
    readonly sourceTitle: string;
    readonly badge: string;
    readonly badgeTitle: string;
    readonly live: boolean;
    readonly removable: boolean;
    readonly removeTitle: string;
}

export interface SettingsToolbarLook {
    readonly note: string;
    readonly addEnabled: boolean;
    readonly addTitle: string;
}

export const NO_RESOURCES_TEXT = "The world holds no registered resource.";
export const ADD_RESOURCE_TEXT = "Add Resource";
export const ADD_RESOURCE_SEARCH_PLACEHOLDER = "Search resources";
export const NO_ADDABLE_RESOURCES_TEXT = "Every registered resource is already in the world";
export const REMOVE_RESOURCE_TEXT = "Remove";
export const REFRESH_SETTINGS_TEXT = "Refresh";
export const REFRESH_SETTINGS_TITLE = "Read the resources again";

const SCENE_BADGE_TEXT = "scene";
const DATA_ASSET_BADGE_TEXT = "data asset";
const LIVE_TEXT = "live";
const SCENE_BADGE_TITLE = "Saved with the active scene";
const DATA_ASSET_BADGE_TITLE = "Edits are written to its data asset file";
const LIVE_BADGE_TITLE = "Changes apply to the running game and are discarded when it stops";
const EDITING_NOTE = "Resources are saved with the active scene; those loaded from a data asset are written to that file as you edit.";
const PLAYING_NOTE = "Resources are live: changes apply to the running game and are discarded when it stops.";
const ADD_TITLE = "Add a registered resource to the world, saved with the active scene";
const ADD_WHILE_PLAYING_TITLE = "Stop the game to add a resource";
const REMOVE_WHILE_PLAYING_TITLE = "Stop the game to remove a resource";
const NO_SOURCE = "";

export function isEditingMode(mode: EditorMode): boolean {
    return mode === "edit";
}

function removeTitleOf(typeName: string, dataAssetPath: string | null, editing: boolean): string {
    if (!editing) return REMOVE_WHILE_PLAYING_TITLE;
    if (dataAssetPath !== null) return `${typeName} comes from the data asset ${dataAssetPath}; take it out of the project manifest's resources to remove it`;
    return `Remove ${typeName} from the world`;
}

export function resourceLookOf(typeName: string, dataAssetPath: string | null, mode: EditorMode): ResourceLook {
    const editing = isEditingMode(mode);
    const fromDataAsset = dataAssetPath !== null;
    return {
        source: dataAssetPath ?? NO_SOURCE,
        sourceTitle: dataAssetPath === null ? NO_SOURCE : `Loaded from the data asset ${dataAssetPath}`,
        badge: !editing ? LIVE_TEXT : fromDataAsset ? DATA_ASSET_BADGE_TEXT : SCENE_BADGE_TEXT,
        badgeTitle: !editing ? LIVE_BADGE_TITLE : fromDataAsset ? DATA_ASSET_BADGE_TITLE : SCENE_BADGE_TITLE,
        live: !editing,
        removable: editing && !fromDataAsset,
        removeTitle: removeTitleOf(typeName, dataAssetPath, editing),
    };
}

export function settingsToolbarLookOf(mode: EditorMode): SettingsToolbarLook {
    const editing = isEditingMode(mode);
    return {note: editing ? EDITING_NOTE : PLAYING_NOTE, addEnabled: editing, addTitle: editing ? ADD_TITLE : ADD_WHILE_PLAYING_TITLE};
}

export function settingsPollIntervalMs(mode: EditorMode): number {
    return isEditingMode(mode) ? ENTITY_LIST_POLL_INTERVAL_MS : SELECTED_ENTITY_PLAY_POLL_INTERVAL_MS;
}
