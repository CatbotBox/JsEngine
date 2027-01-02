import {UNPARENT_TARGET} from "../../engine/ui/tree/hierarchyDrop";
import type {ProjectFileSystem} from "../project/projectFileSystem";
import {asepriteImportProblem, IMPORT_ASEPRITE_LABEL} from "./asepriteImport";
import {CREATE_BLUEPRINT_LABEL} from "./blueprintCreation";
import type {Command} from "./commandRegistry";
import {opensInEditor, projectFileKind, ROOT_FOLDER_PATH} from "./projectFiles";
import type {ProjectFileKind} from "./projectFiles";
import {EXTERNAL_EDITOR_UNAVAILABLE_TEXT, OPEN_IN_CODE_PANEL_LABEL} from "./projectOpening";
import {PREFAB_TAB_SCENES_REASON} from "./sceneDocuments";
import type {SceneDocuments} from "./sceneDocuments";
import {NOT_A_SCENE_REASON} from "./startSceneCommand";
import {askAndCreateTileSet, CREATE_TILE_SET_LABEL, isTileSetPicture, NOT_A_PICTURE_REASON} from "./tileMapCreation";
import {editingProblem, WAITING_REASON} from "./workspaceCommandScope";
import type {WorkspaceCommandScope} from "./workspaceCommandScope";

export interface DataAssetCreation {
    readonly folder: string;
    readonly typeName: string;
}

export interface ProjectItem {
    readonly path: string;
    readonly kind: ProjectFileKind;
}

export interface ProjectOperations {
    readonly currentFolder: string;
    readonly selectedPaths: readonly string[];

    createFolder(parent: string): Promise<void>;
    createScene(folder: string): Promise<void>;
    createBlueprint(folder: string): Promise<void>;
    createPrefab(folder: string): Promise<void>;
    createScript(folder: string): Promise<void>;
    createDataAsset(folder: string, typeName: string): Promise<void>;
    showInExplorer(path: string): Promise<void>;
    reload(): Promise<void>;
    open(path: string, kind: ProjectFileKind): void;
    openExternally(path: string): Promise<void>;
    openInCodePanel(path: string): void;
    rename(path: string): Promise<void>;
    duplicate(paths: readonly string[]): Promise<void>;
    remove(paths: readonly string[]): Promise<void>;
    importAsepriteAnimation(path: string): Promise<void>;
}

export interface AssetCommands {
    readonly createFolder: Command<string>;
    readonly createScene: Command<string>;
    readonly createBlueprint: Command<string>;
    readonly createPrefab: Command<string>;
    readonly createScript: Command<string>;
    readonly createDataAsset: Command<DataAssetCreation>;
    readonly createResource: Command<string>;
    readonly showInExplorer: Command<string>;
    readonly refresh: Command<void>;
    readonly open: Command<ProjectItem>;
    readonly openExternally: Command<string>;
    readonly openInCodePanel: Command<string>;
    readonly hasExternalEditor: () => boolean;
    readonly openSceneAdditive: Command<string>;
    readonly addToScene: Command<string>;
    readonly rename: Command<string>;
    readonly duplicate: Command<readonly string[]>;
    readonly remove: Command<readonly string[]>;
    readonly importAseprite: Command<string | undefined>;
    readonly createTileSet: Command<string | undefined>;
}

export const ASSETS_CATEGORY = "Assets";
export const SHOW_IN_EXPLORER_UNAVAILABLE_REASON = "Show in Explorer needs the desktop app; a browser page cannot open the file manager";
export const NOTHING_SELECTED_IN_PROJECT_REASON = "No files are selected in the Project panel";

const OPEN_LABEL = "Open";
const OPEN_EXTERNALLY_LABEL = "Open in External Editor";
const ALREADY_OPEN_REASON = "This scene is already open";
const SINGLE_PATH = 1;
const NO_PATHS: readonly string[] = [];

function additiveProblem(scenes: SceneDocuments, path: string): string | undefined {
    if (projectFileKind(path) !== "scene") return NOT_A_SCENE_REASON;
    if (scenes.activeTab.kind === "prefab") return PREFAB_TAB_SCENES_REASON;
    return scenes.tabs.tabHolding(path) === undefined ? undefined : ALREADY_OPEN_REASON;
}

function countedLabel(paths: readonly string[], label: string): string {
    return paths.length > SINGLE_PATH ? `${label} ${paths.length} items` : label;
}

export function registerAssetCommands(scope: WorkspaceCommandScope, projectOrNone: () => ProjectOperations | undefined): AssetCommands {
    const registry = scope.registry;
    const project = (): ProjectOperations => {
        const shown = projectOrNone();
        if (shown === undefined) throw new Error(WAITING_REASON);
        return shown;
    };
    const blocked = (): string | undefined => scope.sessionProblem();
    const unwritable = (): string | undefined => scope.writingProblem();
    const editing = (): string | undefined => scope.whenOpen(editingProblem)();
    const currentFolder = (): string => projectOrNone()?.currentFolder ?? ROOT_FOLDER_PATH;
    const selectedPaths = (): readonly string[] => projectOrNone()?.selectedPaths ?? NO_PATHS;
    const shownPath = (): string => selectedPaths()[selectedPaths().length - 1] ?? currentFolder();
    const files = (): ProjectFileSystem => scope.workspace().session.files;
    const needsSelection = (paths: readonly string[]): string | undefined => unwritable() ?? (paths.length === 0 ? NOTHING_SELECTED_IN_PROJECT_REASON : undefined);
    const inFolder = (id: string, label: string, run: (folder: string) => void): Command<string> =>
        registry.addTargeted<string>({id, category: ASSETS_CATEGORY, label, target: currentFolder, disabledReason: unwritable, run});
    return {
        createFolder: inFolder("assets.createFolder", "Create Folder", folder => void project().createFolder(folder)),
        createScene: inFolder("assets.createScene", "Create Scene", folder => void project().createScene(folder)),
        createBlueprint: inFolder("assets.createBlueprint", CREATE_BLUEPRINT_LABEL, folder => void project().createBlueprint(folder)),
        createPrefab: inFolder("assets.createPrefab", "Create Prefab", folder => void project().createPrefab(folder)),
        createScript: inFolder("assets.createScript", "Create Script", folder => void project().createScript(folder)),
        createDataAsset: registry.addTargeted<DataAssetCreation>({
            id: "assets.createDataAsset", category: ASSETS_CATEGORY, label: "Create Data Asset",
            labelFor: creation => `Create ${creation.typeName} Data Asset`,
            choices: () => {
                const folder = currentFolder();
                return (scope.workspaceOrNone()?.dataAssetTypeNames() ?? []).map(typeName => ({folder, typeName}));
            },
            disabledReason: unwritable,
            run: creation => void project().createDataAsset(creation.folder, creation.typeName),
        }),
        createResource: inFolder("assets.createResource", "Create Resource", folder => void scope.workspace().askAndCreateResource(folder)),
        showInExplorer: registry.addTargeted<string>({
            id: "assets.showInExplorer", category: ASSETS_CATEGORY, label: "Show in Explorer", target: shownPath,
            disabledReason: () => blocked() ?? (files().showInFolder === undefined ? SHOW_IN_EXPLORER_UNAVAILABLE_REASON : undefined),
            run: path => void project().showInExplorer(path),
        }),
        refresh: scope.action("assets.refresh", ASSETS_CATEGORY, "Refresh", () => void project().reload()),
        openSceneAdditive: registry.addTargeted<string>({
            id: "assets.openSceneAdditive", category: ASSETS_CATEGORY, label: "Open Scene Additive",
            disabledReason: path => editing() ?? additiveProblem(scope.workspace().scenes, path),
            run: path => void scope.workspace().scenes.openSceneAdditive(path),
        }),
        open: registry.addTargeted<ProjectItem>({
            id: "assets.open", category: ASSETS_CATEGORY, label: OPEN_LABEL,
            labelFor: item => opensInEditor(item.kind) ? OPEN_LABEL : OPEN_EXTERNALLY_LABEL,
            disabledReason: item => blocked() ?? (opensInEditor(item.kind) || files().openExternally !== undefined ? undefined : EXTERNAL_EDITOR_UNAVAILABLE_TEXT),
            run: item => project().open(item.path, item.kind),
        }),
        openExternally: registry.addTargeted<string>({
            id: "assets.openExternally", category: ASSETS_CATEGORY, label: OPEN_EXTERNALLY_LABEL,
            disabledReason: () => blocked() ?? (files().openExternally === undefined ? EXTERNAL_EDITOR_UNAVAILABLE_TEXT : undefined),
            run: path => void project().openExternally(path),
        }),
        openInCodePanel: registry.addTargeted<string>({
            id: "assets.openInCodePanel", category: ASSETS_CATEGORY, label: OPEN_IN_CODE_PANEL_LABEL, disabledReason: blocked,
            run: path => project().openInCodePanel(path),
        }),
        hasExternalEditor: () => scope.workspaceOrNone()?.session.files.openExternally !== undefined,
        addToScene: registry.addTargeted<string>({
            id: "assets.addToScene", category: ASSETS_CATEGORY, label: "Add to Scene", disabledReason: unwritable,
            run: path => void scope.workspace().instantiateAsset(path, {target: UNPARENT_TARGET}),
        }),
        rename: registry.addTargeted<string>({
            id: "assets.rename", category: ASSETS_CATEGORY, label: "Rename", disabledReason: unwritable,
            run: path => void project().rename(path),
        }),
        duplicate: registry.addTargeted<readonly string[]>({
            id: "assets.duplicate", category: ASSETS_CATEGORY, label: "Duplicate", target: selectedPaths,
            labelFor: paths => countedLabel(paths, "Duplicate"), disabledReason: needsSelection,
            run: paths => void project().duplicate(paths),
        }),
        remove: registry.addTargeted<readonly string[]>({
            id: "assets.delete", category: ASSETS_CATEGORY, label: "Delete", target: selectedPaths,
            labelFor: paths => countedLabel(paths, "Delete"), disabledReason: needsSelection,
            run: paths => void project().remove(paths),
        }),
        importAseprite: registry.addTargeted<string | undefined>({
            id: "assets.importAseprite", category: ASSETS_CATEGORY, label: IMPORT_ASEPRITE_LABEL,
            target: () => selectedPaths()[selectedPaths().length - 1],
            disabledReason: path => unwritable() ?? (path === undefined ? NOTHING_SELECTED_IN_PROJECT_REASON : asepriteImportProblem(path)),
            run: path => {
                if (path !== undefined) void project().importAsepriteAnimation(path);
            },
        }),
        createTileSet: registry.addTargeted<string | undefined>({
            id: "assets.createTileSet", category: ASSETS_CATEGORY, label: CREATE_TILE_SET_LABEL,
            target: () => selectedPaths()[selectedPaths().length - 1],
            disabledReason: path => unwritable() ?? (path === undefined || !isTileSetPicture(path) ? NOT_A_PICTURE_REASON : undefined),
            run: path => {
                if (path !== undefined) void askAndCreateTileSet(scope.workspace(), path);
            },
        }),
    };
}
