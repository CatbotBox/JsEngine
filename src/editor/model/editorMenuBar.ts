import {BOTTOM_PANELS} from "../project/dockPanelIds";
import type {DockPanelKind} from "../project/dockPanelIds";
import {choiceEntries, commandEntry, MENU_SEPARATOR, submenuEntry} from "./commandMenuEntries";
import type {MenuEntry} from "./commandMenuEntries";
import type {EditorCommands} from "./editorCommandSet";
import {GAME_VIEW_OPTIONS} from "./gameViewOptions";
import {BLUEPRINT_LABEL, RESOURCE_LABEL, CREATE_LABEL, CREATE_SUBMENU, DATA_ASSET_LABEL, DATA_ASSET_SUBMENU, dataAssetEntries, PREFAB_LABEL, SCRIPT_LABEL} from "./projectMenus";

export interface MenuBarMenu {
    readonly id: string;
    readonly label: string;

    entries(): readonly MenuEntry[];
}

export const FILE_MENU_LABEL = "File";
export const EDIT_MENU_LABEL = "Edit";
export const ASSETS_MENU_LABEL = "Assets";
export const ENTITY_MENU_LABEL = "Entity";
export const WINDOW_MENU_LABEL = "Window";
export const HELP_MENU_LABEL = "Help";

const OPEN_RECENT_LABEL = "Open Recent";
const OPEN_RECENT_SUBMENU = "openRecent";
const VIEW_PANELS: readonly DockPanelKind[] = ["scene", "game", "ui", "blueprint", "hierarchy", "systems", "inspector", "entitySystems"];
const SCENE_PANEL: DockPanelKind = "scene";

function recentScenesMenu(commands: EditorCommands): MenuEntry[] {
    const file = commands.file;
    return [...choiceEntries(file.openRecent, path => path), MENU_SEPARATOR, commandEntry(file.clearRecent)];
}

function fileMenu(commands: EditorCommands): MenuEntry[] {
    const file = commands.file;
    return [
        commandEntry(file.newScene),
        commandEntry(file.openScene),
        submenuEntry(OPEN_RECENT_SUBMENU, OPEN_RECENT_LABEL, recentScenesMenu(commands)),
        MENU_SEPARATOR,
        commandEntry(file.save),
        commandEntry(file.saveAs),
        commandEntry(file.saveAll),
        MENU_SEPARATOR,
        commandEntry(file.setStartScene),
        commandEntry(file.projectSettings),
        commandEntry(file.build),
        commandEntry(file.exportZip),
        ...file.offersWebsite() ? [commandEntry(file.exportWebsite)] : [],
        ...file.offersProjectCode() ? [commandEntry(file.runProjectCode)] : [],
        MENU_SEPARATOR,
        commandEntry(file.closeProject),
    ];
}

function editMenu(commands: EditorCommands): MenuEntry[] {
    const {edit, play} = commands;
    return [
        commandEntry(edit.undo),
        commandEntry(edit.redo),
        commandEntry(edit.undoHistory),
        MENU_SEPARATOR,
        commandEntry(edit.cut),
        commandEntry(edit.copy),
        commandEntry(edit.paste),
        commandEntry(edit.duplicate),
        commandEntry(edit.rename),
        commandEntry(edit.remove),
        MENU_SEPARATOR,
        commandEntry(edit.selectAll),
        commandEntry(edit.frameSelected),
        MENU_SEPARATOR,
        commandEntry(play.play),
        commandEntry(play.pause),
        commandEntry(play.step),
        commandEntry(play.previewTweens),
        MENU_SEPARATOR,
        commandEntry(edit.preferences),
    ];
}

function assetsMenu(commands: EditorCommands): MenuEntry[] {
    const assets = commands.assets;
    return [
        submenuEntry(CREATE_SUBMENU, CREATE_LABEL, [
            commandEntry(assets.createFolder, "Folder"),
            commandEntry(assets.createScene, "Scene"),
            commandEntry(assets.createPrefab, PREFAB_LABEL),
            commandEntry(assets.createScript, SCRIPT_LABEL),
            commandEntry(assets.createBlueprint, BLUEPRINT_LABEL),
            MENU_SEPARATOR,
            commandEntry(assets.createResource, RESOURCE_LABEL),
            submenuEntry(DATA_ASSET_SUBMENU, DATA_ASSET_LABEL, dataAssetEntries(commands.assets, undefined)),
        ]),
        MENU_SEPARATOR,
        commandEntry(assets.showInExplorer),
        commandEntry(assets.refresh),
    ];
}

function entityMenu(commands: EditorCommands): MenuEntry[] {
    const entity = commands.entity;
    return [
        commandEntry(entity.createEmpty),
        commandEntry(entity.createEmptyChild),
        MENU_SEPARATOR,
        commandEntry(entity.createCamera, "Camera"),
        commandEntry(entity.createSprite, "Sprite"),
        commandEntry(entity.createTileMap, "Tile Map"),
        commandEntry(entity.createText, "Text"),
        commandEntry(entity.createMesh, "Mesh"),
        MENU_SEPARATOR,
        commandEntry(entity.createDirectionalLight, "Directional Light"),
        commandEntry(entity.createPointLight, "Point Light"),
        commandEntry(entity.createAmbientLight, "Ambient Light"),
    ];
}

function windowMenu(commands: EditorCommands): MenuEntry[] {
    const {view, window} = commands;
    return [
        ...GAME_VIEW_OPTIONS.map(option => commandEntry(view.gameViewOptions[option])),
        commandEntry(view.othersSelections),
        MENU_SEPARATOR,
        ...VIEW_PANELS.flatMap(panel => panel === SCENE_PANEL ? [commandEntry(window.panels[panel]), commandEntry(window.newSceneView)] : [commandEntry(window.panels[panel])]),
        MENU_SEPARATOR,
        ...BOTTOM_PANELS.map(panel => commandEntry(window.panels[panel])),
        MENU_SEPARATOR,
        commandEntry(window.resetLayout),
    ];
}

function helpMenu(commands: EditorCommands): MenuEntry[] {
    return [commandEntry(commands.help.commandPalette), commandEntry(commands.help.keyboardShortcuts)];
}

export function editorMenuBar(commands: EditorCommands): MenuBarMenu[] {
    return [
        {id: "file", label: FILE_MENU_LABEL, entries: () => fileMenu(commands)},
        {id: "edit", label: EDIT_MENU_LABEL, entries: () => editMenu(commands)},
        {id: "assets", label: ASSETS_MENU_LABEL, entries: () => assetsMenu(commands)},
        {id: "entity", label: ENTITY_MENU_LABEL, entries: () => entityMenu(commands)},
        {id: "window", label: WINDOW_MENU_LABEL, entries: () => windowMenu(commands)},
        {id: "help", label: HELP_MENU_LABEL, entries: () => helpMenu(commands)},
    ];
}
