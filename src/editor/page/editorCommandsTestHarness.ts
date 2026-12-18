import type {Entity} from "../../engine/core";
import {menuItemsOf} from "./commandMenus";
import type {MenuEntry} from "../model/commandMenuEntries";
import {CommandRegistry} from "../model/commandRegistry";
import {registerEditorCommands} from "./editorCommands";
import type {EditorCommandHost, EditorCommandViews} from "./editorCommands";
import type {EditorCommands} from "../model/editorCommandSet";
import {editorMenuBar} from "../model/editorMenuBar";
import type {EditorSceneTab, TabHistory} from "../model/sceneDocuments";
import {SceneTabs} from "../model/sceneTabs";
import type {SceneEntry} from "../model/sceneTabs";
import type {DockPanelId} from "../project/dockPanelIds";
import {DOCK_PANEL_KINDS} from "../project/dockPanelIds";
import {MENU_SEPARATOR} from "../model/commandMenuEntries";
import type {MenuAction, MenuItem, MenuSubmenu} from "./popupMenu";
import {DEFAULT_GAME_VIEW_OPTIONS, isLayoutMaximized, withGameViewOption} from "../model/gameViewOptions";
import type {GameViewOptionChoice, GameViewOptions} from "../model/gameViewOptions";
import {DEFAULT_SNAP_STEPS, withSnapStep} from "../model/snapSteps";
import {entityTemplateProblem} from "../model/entityTemplates";
import type {EntityTemplate} from "../model/entityTemplates";
import {DEFAULT_HANDLE_MODES} from "../model/handleModes";
import type {HandleModes} from "../model/handleModes";
import type {SnapStepChoice} from "../model/snapSteps";

export const FIRST = 3 as Entity;
export const SECOND = 7 as Entity;
export const MAIN_SCENE = "scenes/main.scene.json";
export const LEVEL_SCENE = "scenes/level.scene.json";
const MAIN_SCENE_ID = 1;
const FAKE_HISTORY = {} as TabHistory;
const GAME_TYPE_NAMES: ReadonlySet<string> = new Set(["Camera", "LocalPosition", "Sprite", "TextSprite", "DirectionalLight", "PointLight", "AmbientLight"]);

export interface FakeEditor {
    readonly registry: CommandRegistry;
    readonly commands: EditorCommands;
    readonly calls: string[];
    readonly workspace: FakeWorkspace;
    readonly scenes: FakeScenes;
    mount(): void;
}

export interface FakeScenes {
    readonly tabs: SceneTabs<TabHistory>;
    startScene: string | null;
    activeSceneId: number;
    recent: string[];
}

export interface FakeWorkspace {
    mode: "edit" | "play" | "paused";
    tool: string;
    closed: boolean;
    selection: readonly Entity[];
    entityClipboard: string | undefined;
    worldStoppedError: string | null;
    snapSteps: typeof DEFAULT_SNAP_STEPS;
    snapEnabled: boolean;
    selectionRotated: boolean;
    openExternally: boolean;
    showInFolder: boolean;
    undoLabel: string | undefined;
    entityKeysFocused: boolean;
    gameViewOptions: GameViewOptions;
    projectSelection: readonly string[];
    handleModes: HandleModes;
    tweenPreviewing: boolean;
    selectionHasTween: boolean;
    readOnly: boolean;
}

export function fakeEditor(closeProject?: () => void): FakeEditor {
    const calls: string[] = [];
    const workspace: FakeWorkspace = {
        mode: "edit", tool: "move", closed: false, selection: [], entityClipboard: undefined,
        worldStoppedError: null, snapSteps: DEFAULT_SNAP_STEPS, snapEnabled: false, selectionRotated: false, openExternally: false, showInFolder: false, undoLabel: undefined, entityKeysFocused: true,
        gameViewOptions: DEFAULT_GAME_VIEW_OPTIONS, projectSelection: [], handleModes: DEFAULT_HANDLE_MODES, tweenPreviewing: false, selectionHasTween: false, readOnly: false,
    };
    const openPanels = new Set<DockPanelId>(DOCK_PANEL_KINDS);
    const floatingPanels = new Map<DockPanelId, string>();
    let maximized: DockPanelId | undefined;
    let aspect = "free";
    let mounted = false;
    const scenes: FakeScenes = {tabs: new SceneTabs<TabHistory>(() => FAKE_HISTORY), startScene: null, activeSceneId: MAIN_SCENE_ID, recent: []};
    const sceneDocuments = {
        get tabs() { return scenes.tabs; },
        get activeTab() { return scenes.tabs.active; },
        get startScene() { return scenes.startScene; },
        get worldScenes() { return {scenes: [], activeSceneId: scenes.activeSceneId}; },
        activeEntry: () => scenes.tabs.active.entryOfScene(scenes.activeSceneId) ?? scenes.tabs.active.loadedScenes()[0],
        recentScenes: () => scenes.recent,
        clearRecentScenes: () => scenes.recent = [],
        newScene: () => calls.push("newScene"),
        save: () => calls.push("save"),
        saveAs: () => calls.push("saveAs"),
        saveAll: () => calls.push("saveAll"),
        openRecent: (path: string) => calls.push(`openRecent ${path}`),
        openSceneAdditive: (path: string) => calls.push(`openSceneAdditive ${path}`),
        setStartScene: (path: string) => calls.push(`setStartScene ${path}`),
        setActiveScene: (entry: SceneEntry) => calls.push(`setActiveScene ${entry.path}`),
        saveEntry: (entry: SceneEntry) => calls.push(`saveEntry ${entry.path}`),
        saveEntryAs: (entry: SceneEntry) => calls.push(`saveEntryAs ${entry.path}`),
        loadScene: (entry: SceneEntry) => calls.push(`loadScene ${entry.path}`),
        unloadScene: (entry: SceneEntry, removed: boolean) => calls.push(`${removed ? "removeScene" : "unloadScene"} ${entry.path}`),
        closeTab: (tab: EditorSceneTab) => calls.push(`closeTab ${tab.name}`),
    };
    const views = {
        workspace: {
            get mode() { return workspace.mode; },
            get sceneViewShown() { return !isLayoutMaximized(workspace.gameViewOptions, workspace.mode); },
            get tool() { return workspace.tool; },
            get closed() { return workspace.closed; },
            get readOnly() { return workspace.readOnly; },
            get recording() { return workspace.mode === "edit"; },
            get selection() { return workspace.selection; },
            get primary() { return workspace.selection[workspace.selection.length - 1]; },
            get entities() { return [{entity: FIRST}, {entity: SECOND}]; },
            get entityClipboard() { return workspace.entityClipboard; },
            componentClipboard: undefined,
            get worldStoppedError() { return workspace.worldStoppedError; },
            get snapSteps() { return workspace.snapSteps; },
            undo: {
                get undoLabel() { return workspace.undoLabel; },
                redoLabel: undefined,
                get canUndo() { return workspace.undoLabel !== undefined; },
                canRedo: false,
            },
            session: {
                files: {
                    get openExternally() { return workspace.openExternally ? () => Promise.resolve() : undefined; },
                    get showInFolder() { return workspace.showInFolder ? () => Promise.resolve() : undefined; },
                },
                audio: {unlock: () => calls.push("unlockAudio")},
            },
            get gameViewOptions() { return workspace.gameViewOptions; },
            setGameViewOption: (choice: GameViewOptionChoice) => workspace.gameViewOptions = withGameViewOption(workspace.gameViewOptions, choice),
            dataAssetTypeNames: () => ["SwarmTuning"],
            scenes: sceneDocuments,
            undoLast: () => calls.push("undoLast"),
            destroy: (entities: readonly Entity[]) => calls.push(`destroy ${entities.join(",")}`),
            createEmpty: (parent: Entity | null) => calls.push(`createEmpty ${parent}`),
            select: (entities: readonly Entity[]) => calls.push(`select ${entities.join(",")}`),
            setMode: (mode: string) => calls.push(`setMode ${mode}`),
            get tweenPreviewing() { return workspace.tweenPreviewing; },
            get selectionHasTween() { return workspace.selectionHasTween; },
            toggleTweenPreview: () => calls.push("toggleTweenPreview"),
            setTool: (tool: string) => calls.push(`setTool ${tool}`),
            setSnapStep: (choice: SnapStepChoice) => workspace.snapSteps = withSnapStep(workspace.snapSteps, choice),
            get snapEnabled() { return workspace.snapEnabled; },
            setSnapEnabled: (enabled: boolean) => workspace.snapEnabled = enabled,
            get handleModes() { return workspace.handleModes; },
            setHandleModes: (modes: HandleModes) => workspace.handleModes = modes,
            templateProblem: (template: EntityTemplate) => entityTemplateProblem(template, GAME_TYPE_NAMES),
            createFromTemplate: (template: EntityTemplate) => calls.push(`createFromTemplate ${template}`),
            extractInlineImage: (entity: Entity, typeName: string, key: string) => calls.push(`extractInlineImage ${entity} ${typeName}.${key}`),
            inlinePatternFile: (entity: Entity, typeName: string, key: string) => calls.push(`inlinePatternFile ${entity} ${typeName}.${key}`),
        },
        scene: {capturesKeys: false, get selectionRotated() { return workspace.selectionRotated; }},
        hierarchy: {beginRename: (entity: Entity) => calls.push(`beginRename ${entity}`)},
        project: {panel: {
            currentFolder: "assets",
            get selectedPaths() { return workspace.projectSelection; },
            createFolder: (folder: string) => calls.push(`createFolder ${folder}`),
            createBlueprint: (folder: string) => calls.push(`createBlueprint ${folder}`),
            createPrefab: (folder: string) => calls.push(`createPrefab ${folder}`),
            createScript: (folder: string) => calls.push(`createScript ${folder}`),
            showInExplorer: (path: string) => calls.push(`showInExplorer ${path}`),
            duplicate: (paths: readonly string[]) => calls.push(`duplicate ${paths.join(",")}`),
            remove: (paths: readonly string[]) => calls.push(`remove ${paths.join(",")}`),
            open: (path: string) => calls.push(`open ${path}`),
            importAsepriteAnimation: (path: string) => calls.push(`importAsepriteAnimation ${path}`),
        }},
        dataAssets: {hasFocus: () => false, dirty: false},
    } as unknown as EditorCommandViews;
    const host: EditorCommandHost = {
        closeProject,
        views: () => mounted ? views : undefined,
        showPanel: panel => {
            openPanels.add(panel);
            calls.push(`showPanel ${panel}`);
        },
        panelOpen: panel => openPanels.has(panel),
        closePanel: panel => {
            openPanels.delete(panel);
            calls.push(`closePanel ${panel}`);
        },
        panelMaximized: panel => maximized === panel,
        toggleMaximized: panel => maximized = maximized === panel ? undefined : panel,
        addPanelBeside: (panel, besidePanel) => {
            openPanels.add(panel);
            calls.push(`addPanelBeside ${panel} ${besidePanel}`);
        },
        openSceneView: () => calls.push("openSceneView"),
        panelFloating: panel => floatingPanels.has(panel),
        panelHasOwnWindow: panel => [...floatingPanels.values()].filter(window => window === floatingPanels.get(panel)).length === 1,
        floatPanel: panel => {
            floatingPanels.set(panel, `float-${panel}`);
            calls.push(`floatPanel ${panel}`);
        },
        dockPanel: panel => {
            floatingPanels.delete(panel);
            calls.push(`dockPanel ${panel}`);
        },
        resetLayout: () => calls.push("resetLayout"),
        openPreferences: () => calls.push("openPreferences"),
        gameViewAspect: () => aspect,
        setGameViewAspect: id => aspect = id,
        textSelected: () => false,
        entityKeysFocused: () => workspace.entityKeysFocused,
        toggleCommandPalette: () => calls.push("palette"),
        showKeyboardShortcuts: () => calls.push("shortcuts"),
        openSceneChooser: () => calls.push("openSceneChooser"),
        openProjectSettings: () => calls.push("openProjectSettings"),
        buildUnavailableReason: () => undefined,
        openBuildWindow: () => calls.push("openBuildWindow"),
        focusView: view => calls.push(`focusView ${view}`),
    };
    const registry = new CommandRegistry();
    const commands = registerEditorCommands(registry, host);
    return {registry, commands, calls, workspace, scenes, mount: () => mounted = true};
}

export function labels(items: readonly MenuItem[]): string[] {
    return items.map(item => item === MENU_SEPARATOR ? "-" : item.label);
}

export function find(items: readonly MenuItem[], ...path: readonly string[]): MenuAction | MenuSubmenu {
    let current: readonly MenuItem[] = items;
    let found: MenuAction | MenuSubmenu | undefined;
    for (const label of path) {
        found = current.find((item): item is MenuAction | MenuSubmenu => item !== MENU_SEPARATOR && item.label === label);
        if (found === undefined) throw new Error(`no menu item ${path.join(" > ")}`);
        current = "items" in found ? found.items : [];
    }
    if (found === undefined) throw new Error("empty path");
    return found;
}

export function action(items: readonly MenuItem[], ...path: readonly string[]): MenuAction {
    const found = find(items, ...path);
    if ("items" in found) throw new Error(`${path.join(" > ")} is a submenu`);
    return found;
}

export function menuBarItems(editor: FakeEditor): ReadonlyMap<string, MenuItem[]> {
    return new Map(editorMenuBar(editor.commands).map(menu => [menu.label, menuItemsOf(menu.entries())]));
}

export function menuNamed(menus: ReadonlyMap<string, MenuItem[]>, label: string): MenuItem[] {
    const menu = menus.get(label);
    if (menu === undefined) throw new Error(`no menu ${label}`);
    return menu;
}

export function items(entries: readonly MenuEntry[]): MenuItem[] {
    return menuItemsOf(entries);
}

export function sceneEntry(editor: FakeEditor, path: string | null, sceneId: number | null, loaded = true): SceneEntry {
    const entry = editor.scenes.tabs.entry(path, sceneId, loaded);
    editor.scenes.tabs.active.scenes.push(entry);
    return entry;
}

export function openMain(editor: FakeEditor): SceneEntry {
    const tab = editor.scenes.tabs.active;
    tab.scenes.splice(0, tab.scenes.length);
    return sceneEntry(editor, MAIN_SCENE, MAIN_SCENE_ID);
}
