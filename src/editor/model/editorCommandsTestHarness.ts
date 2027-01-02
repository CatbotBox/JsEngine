import {GUEST_TEXTS} from "./guestAccess";
import type {Entity} from "../../engine/core";
import type {EmitterPreviewAction, EmitterPreviewState} from "../editorProtocol";
import {registerAssetCommands} from "./assetCommands";
import type {ProjectOperations} from "./assetCommands";
import {MENU_SEPARATOR, withTidySeparators} from "./commandMenuEntries";
import type {CommandMenuEntry, MenuEntry} from "./commandMenuEntries";
import {CommandRegistry} from "./commandRegistry";
import {registerComponentCommands} from "./componentCommands";
import {registerEditCommands} from "./editCommands";
import type {EditorCommands} from "./editorCommandSet";
import {editorMenuBar} from "./editorMenuBar";
import type {EditorWorkspace} from "./editorWorkspace";
import {registerEntityCommands} from "./entityCommands";
import {registerFileCommands} from "./fileCommands";
import {registerHelpCommands} from "./helpCommands";
import {registerParticleCommands} from "./particleCommands";
import {registerPlayCommands} from "./playCommands";
import type {PlayControls} from "./playCommands";
import {pauseToggleTarget, playToggleProblem, playToggleTarget, worldStoppedReason} from "./playModeRules";
import {registerPrefabCommands} from "./prefabCommands";
import {registerSceneCommands} from "./sceneCommands";
import {registerTileCommands} from "./tileCommands";
import {registerToolCommands} from "./toolCommands";
import {registerViewCommands} from "./viewCommands";
import {registerWindowCommands} from "./windowCommands";
import {WorkspaceCommandScope} from "./workspaceCommandScope";
import type {EditorSceneTab, TabHistory} from "./sceneDocuments";
import {SceneTabs} from "./sceneTabs";
import type {SceneEntry} from "./sceneTabs";
import type {DockPanelId} from "../project/dockPanelIds";
import {DOCK_PANEL_KINDS} from "../project/dockPanelIds";
import {DEFAULT_GAME_VIEW_OPTIONS, isLayoutMaximized, withGameViewOption} from "./gameViewOptions";
import type {GameViewOptionChoice, GameViewOptions} from "./gameViewOptions";
import {DEFAULT_SNAP_STEPS, withSnapStep} from "./snapSteps";
import {entityTemplateProblem} from "./entityTemplates";
import type {EntityTemplate} from "./entityTemplates";
import {DEFAULT_HANDLE_MODES} from "./handleModes";
import type {HandleModes} from "./handleModes";
import type {SnapStepChoice} from "./snapSteps";

export const FIRST = 3 as Entity;
export const SECOND = 7 as Entity;
export const MAIN_SCENE = "scenes/main.scene.json";
export const LEVEL_SCENE = "scenes/level.scene.json";
const MAIN_SCENE_ID = 1;
const FAKE_HISTORY = {} as TabHistory;
const GAME_TYPE_NAMES: ReadonlySet<string> = new Set(["Camera", "LocalPosition", "Sprite", "TextSprite", "DirectionalLight", "PointLight", "AmbientLight"]);

export interface MenuAction {
    readonly label: string;
    readonly disabled: boolean;
    readonly commandId: string;
    readonly shortcut?: string;
    readonly title?: string;
    readonly checked?: boolean;

    run(): void;
}

export interface MenuSubmenu {
    readonly id?: string;
    readonly label: string;
    readonly items: readonly MenuItem[];
    readonly checked?: boolean;
}

export type MenuItem = MenuAction | MenuSubmenu | typeof MENU_SEPARATOR;

export interface FakeEditor {
    readonly registry: CommandRegistry;
    readonly commands: EditorCommands;
    readonly calls: string[];
    readonly workspace: FakeWorkspace;
    readonly scenes: FakeScenes;
    mount(): void;

    offerFolders(): void;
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
    othersSelectionsShown: boolean;
    projectSelection: readonly string[];
    handleModes: HandleModes;
    tweenPreviewing: boolean;
    emitterPreview: EmitterPreviewState;
    selectionHasTween: boolean;
    readOnly: boolean;
}

function fakePlayControls(scope: WorkspaceCommandScope, workspace: FakeWorkspace, calls: string[]): PlayControls {
    const stoppedProblem = scope.whenOpen(open => worldStoppedReason(open.worldStoppedError));
    const playProblem = scope.whenOpen(open => playToggleProblem(open.mode, open.worldStoppedError));
    return {
        get mode() { return workspace.mode; },
        get playProblem() { return playProblem(); },
        get pauseProblem() { return stoppedProblem(); },
        get stepProblem() { return stoppedProblem(); },
        togglePlay: () => calls.push(`setMode ${playToggleTarget(workspace.mode)}`),
        togglePause: () => calls.push(`setMode ${pauseToggleTarget(workspace.mode)}`),
        step: () => calls.push("step"),
    };
}

export function fakeEditor(): FakeEditor {
    const calls: string[] = [];
    const workspace: FakeWorkspace = {
        mode: "edit", tool: "move", closed: false, selection: [], entityClipboard: undefined,
        worldStoppedError: null, snapSteps: DEFAULT_SNAP_STEPS, snapEnabled: false, selectionRotated: false, openExternally: false, showInFolder: false, undoLabel: undefined, entityKeysFocused: true,
        gameViewOptions: DEFAULT_GAME_VIEW_OPTIONS, othersSelectionsShown: true, projectSelection: [], handleModes: DEFAULT_HANDLE_MODES, tweenPreviewing: false, emitterPreview: {emitters: 0, paused: false}, selectionHasTween: false, readOnly: false,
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
    const openWorkspace = {
        get mode() { return workspace.mode; },
        get sceneViewShown() { return !isLayoutMaximized(workspace.gameViewOptions, workspace.mode); },
        get tool() { return workspace.tool; },
        get closed() { return workspace.closed; },
        get readOnly() { return workspace.readOnly; },
        readOnlyTexts: GUEST_TEXTS,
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
        },
        get gameViewOptions() { return workspace.gameViewOptions; },
        othersSelections: {get shown() { return workspace.othersSelectionsShown; }},
        setOthersSelectionsShown: (shown: boolean) => workspace.othersSelectionsShown = shown,
        setGameViewOption: (choice: GameViewOptionChoice) => workspace.gameViewOptions = withGameViewOption(workspace.gameViewOptions, choice),
        dataAssetTypeNames: () => ["SwarmTuning"],
        scenes: sceneDocuments,
        undoLast: () => calls.push("undoLast"),
        destroy: (entities: readonly Entity[]) => calls.push(`destroy ${entities.join(",")}`),
        createEmpty: (parent: Entity | null) => calls.push(`createEmpty ${parent}`),
        select: (entities: readonly Entity[]) => calls.push(`select ${entities.join(",")}`),
        setMode: (mode: string) => calls.push(`setMode ${mode}`),
        get tweenPreviewing() { return workspace.tweenPreviewing; },
        get emitterPreview() { return workspace.emitterPreview; },
        get selectionHasTween() { return workspace.selectionHasTween; },
        toggleTweenPreview: () => calls.push("toggleTweenPreview"),
        controlEmitterPreview: (action: EmitterPreviewAction) => calls.push(`${action} emitters`),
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
    } as unknown as EditorWorkspace;
    const project = {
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
    } as unknown as ProjectOperations;
    const registry = new CommandRegistry(), offering = {folders: false};
    const scope = new WorkspaceCommandScope(registry, () => mounted ? openWorkspace : undefined);
    const playControls = fakePlayControls(scope, workspace, calls);
    const commands: EditorCommands = {
        registry,
        file: registerFileCommands(scope, {
            openSceneChooser: () => calls.push("openSceneChooser"),
            saveAs: () => void openWorkspace.scenes.saveAs(),
            openProjectSettings: () => calls.push("openProjectSettings"),
            openBuildWindow: () => calls.push("openBuildWindow"),
            closeProject: () => calls.push("closeProject"),
            otherDocuments: {focused: () => false, dirty: () => false, save: async () => void calls.push("saveDataAssets")},
            buildUnavailableReason: () => undefined,
            exportZip: () => undefined,
            exportZipProblem: () => undefined,
            runProjectCode: () => undefined,
            offersProjectCode: () => false,
            openFolder: () => calls.push("openFolder"),
            offersFolders: () => offering.folders,
        }),
        scene: registerSceneCommands(scope),
        edit: registerEditCommands(scope, {
            showHistory: () => calls.push("showPanel history"),
            frameSelection: () => calls.push("focusSelection"),
            openPreferences: () => calls.push("openPreferences"),
            beginRename: entity => calls.push(`beginRename ${entity}`),
            textSelected: () => false,
            entityKeysFocused: () => workspace.entityKeysFocused,
        }),
        assets: registerAssetCommands(scope, () => mounted ? project : undefined),
        entity: registerEntityCommands(scope),
        play: registerPlayCommands(scope, () => playControls),
        particles: registerParticleCommands(scope),
        tiles: registerTileCommands(scope),
        tools: registerToolCommands(scope, {capturesKeys: () => false, selectionRotated: () => workspace.selectionRotated}),
        view: registerViewCommands(scope, {
            focusView: view => calls.push(`focusView ${view}`),
            aspect: {gameViewAspect: () => aspect, setGameViewAspect: id => aspect = id},
        }),
        window: registerWindowCommands(registry, {
            newSceneView: () => calls.push("openSceneView"),
            maximizing: {
                panelMaximized: panel => maximized === panel,
                toggleMaximized: panel => maximized = maximized === panel ? undefined : panel,
            },
            floating: {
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
            },
            showPanel: panel => {
                openPanels.add(panel);
                calls.push(`showPanel ${panel}`);
            },
            panelOpen: panel => openPanels.has(panel),
            closePanel: panel => {
                openPanels.delete(panel);
                calls.push(`closePanel ${panel}`);
            },
            addPanelBeside: (panel, besidePanel) => {
                openPanels.add(panel);
                calls.push(`addPanelBeside ${panel} ${besidePanel}`);
            },
            resetLayout: () => calls.push("resetLayout"),
        }),
        help: registerHelpCommands(registry, {
            toggleCommandPalette: () => calls.push("palette"),
            showKeyboardShortcuts: () => calls.push("shortcuts"),
        }),
        component: registerComponentCommands(scope),
        prefab: registerPrefabCommands(scope),
    };
    return {registry, commands, calls, workspace, scenes, mount: () => mounted = true, offerFolders: () => offering.folders = true};
}

function commandItem(entry: CommandMenuEntry): MenuAction {
    const state = entry.state();
    return {
        label: entry.label ?? state.label,
        disabled: !state.enabled,
        commandId: entry.commandId,
        run: () => entry.run(),
        ...(state.shortcutText === undefined ? {} : {shortcut: state.shortcutText}),
        ...(state.reason === undefined ? {} : {title: state.reason}),
        ...(state.checked === undefined ? {} : {checked: state.checked}),
    };
}

export function menuItemsOf(entries: readonly MenuEntry[]): MenuItem[] {
    return withTidySeparators(entries).map((entry): MenuItem => {
        if (entry === MENU_SEPARATOR) return MENU_SEPARATOR;
        if (entry.kind === "command") return commandItem(entry);
        const checked = entry.checked?.();
        return {id: entry.id, label: entry.label, items: menuItemsOf(entry.entries), ...(checked === undefined ? {} : {checked})};
    });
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
