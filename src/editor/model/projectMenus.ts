import {isAsepriteImportCandidate} from "./asepriteImport";
import type {AssetCommands, ProjectItem} from "./assetCommands";
import {commandEntryFor, MENU_SEPARATOR, submenuEntry} from "./commandMenuEntries";
import type {MenuEntry} from "./commandMenuEntries";
import type {Command} from "./commandRegistry";
import {isAssetKind, isImageKind, isTextKind, opensInEditor} from "./projectFiles";

export interface ProjectMenuCommands {
    readonly assets: AssetCommands;
    readonly file: {readonly setStartScene: Command<string | undefined>};
}

export const CREATE_LABEL = "Create";
export const CREATE_SUBMENU = "create";
export const DATA_ASSET_LABEL = "Data Asset";
export const DATA_ASSET_SUBMENU = "createDataAsset";
export const RESOURCE_LABEL = "Resource";
export const PREFAB_LABEL = "Prefab";
export const SCRIPT_LABEL = "Script";
export const BLUEPRINT_LABEL = "Blueprint";

const NEW_FOLDER_LABEL = "New Folder";
const NEW_SCENE_LABEL = "New Scene";
const NEW_BLUEPRINT_LABEL = "New Blueprint";

function selectionIncluding(path: string, selection: readonly string[]): readonly string[] {
    return selection.includes(path) ? selection : [path];
}

export function dataAssetEntries(assets: Pick<AssetCommands, "createDataAsset">, folder: string | undefined): MenuEntry[] {
    const command = assets.createDataAsset;
    return command.choices().map(choice => commandEntryFor(command, folder === undefined ? choice : {folder, typeName: choice.typeName}, choice.typeName));
}

export function projectFolderMenu(commands: ProjectMenuCommands, folder: string, isRoot: boolean, selection: readonly string[] = [folder]): MenuEntry[] {
    const assets = commands.assets;
    const entries: MenuEntry[] = [
        commandEntryFor(assets.createFolder, folder, NEW_FOLDER_LABEL),
        commandEntryFor(assets.createScene, folder, NEW_SCENE_LABEL),
        commandEntryFor(assets.createBlueprint, folder, NEW_BLUEPRINT_LABEL),
        submenuEntry(CREATE_SUBMENU, CREATE_LABEL, [
            commandEntryFor(assets.createPrefab, folder, PREFAB_LABEL),
            commandEntryFor(assets.createScript, folder, SCRIPT_LABEL),
            MENU_SEPARATOR,
            commandEntryFor(assets.createResource, folder, RESOURCE_LABEL),
            submenuEntry(DATA_ASSET_SUBMENU, DATA_ASSET_LABEL, dataAssetEntries(assets, folder)),
        ]),
        MENU_SEPARATOR,
        commandEntryFor(assets.showInExplorer, folder),
    ];
    if (!isRoot) {
        const targets = selectionIncluding(folder, selection);
        entries.push(MENU_SEPARATOR, commandEntryFor(assets.rename, folder), commandEntryFor(assets.duplicate, targets), commandEntryFor(assets.remove, targets));
    }
    return entries;
}

function openingEntries(assets: AssetCommands, item: ProjectItem): MenuEntry[] {
    const isExternal = assets.hasExternalEditor(), entries: MenuEntry[] = [];
    if (isExternal || opensInEditor(item.kind)) entries.push(commandEntryFor(assets.open, item));
    if (isExternal && isTextKind(item.kind)) entries.push(commandEntryFor(assets.openInCodePanel, item.path));
    if (isExternal && item.kind === "blueprint") entries.push(commandEntryFor(assets.openExternally, item.path));
    return entries;
}

export function projectItemMenu(commands: ProjectMenuCommands, item: ProjectItem, selection: readonly string[] = [item.path]): MenuEntry[] {
    const assets = commands.assets;
    const targets = selectionIncluding(item.path, selection);
    const entries = openingEntries(assets, item);
    if (item.kind === "scene") entries.push(commandEntryFor(assets.openSceneAdditive, item.path), commandEntryFor(commands.file.setStartScene, item.path));
    if (isAssetKind(item.kind)) entries.push(commandEntryFor(assets.addToScene, item.path));
    if (isImageKind(item.kind)) entries.push(commandEntryFor(assets.createTileSet, item.path));
    if (isAsepriteImportCandidate(item.path)) entries.push(commandEntryFor(assets.importAseprite, item.path));
    if (entries.length > 0) entries.push(MENU_SEPARATOR);
    entries.push(
        commandEntryFor(assets.showInExplorer, item.path),
        MENU_SEPARATOR,
        commandEntryFor(assets.rename, item.path),
        commandEntryFor(assets.duplicate, targets),
        commandEntryFor(assets.remove, targets),
    );
    return entries;
}
