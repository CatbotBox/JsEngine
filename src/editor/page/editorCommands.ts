import type {Entity} from "../../engine/core";
import {UNPARENT_TARGET} from "../../engine/ui/tree/hierarchyDrop";
import type {EditorComponentDetails, EditorMode} from "../editorProtocol";
import type {Command, CommandRegistry, VoidCommandSpec} from "../model/commandRegistry";
import {asepriteImportProblem, IMPORT_ASEPRITE_LABEL} from "../model/asepriteImport";
import type {DataAssetsView} from "./dataAssetsView";
import {DOCK_PANEL_TITLES} from "./editorPanels";
import {EDITOR_TOOLS} from "../model/editorTools";
import type {EditorTool} from "../model/editorTools";
import type {EditorWorkspace} from "../model/editorWorkspace";
import {registerEditCommands} from "../model/editCommands";
import type {EditCommands} from "../model/editCommands";
import {registerEntityCommands} from "../model/entityCommands";
import type {EntityCommands} from "../model/entityCommands";
import {GAME_VIEW_ASPECTS, gameViewAspectOf} from "../model/gameViewAspect";
import {handleRotationProblem, withHandlePositionToggled, withHandleRotationToggled} from "../model/handleModes";
import {GAME_VIEW_OPTION_LABELS, GAME_VIEW_OPTIONS} from "../model/gameViewOptions";
import type {GameViewOption} from "../model/gameViewOptions";
import type {HierarchyView} from "./hierarchyView";
import type {ImageFieldTarget} from "../model/imageExtraction";
import {
    PAUSE_COMMAND_ID,
    PAUSE_LABEL,
    pauseToggleTarget,
    PLAY_COMMAND_ID,
    PLAY_LABEL,
    PLAY_SHORTCUT,
    playToggleLabel,
    playToggleProblem,
    playToggleTarget,
    STEP_COMMAND_ID,
    STEP_LABEL,
    worldStoppedReason,
} from "../model/playModeRules";
import {opensInEditor, projectFileKind, ROOT_FOLDER_PATH} from "../model/projectFiles";
import type {ProjectFileKind} from "../model/projectFiles";
import {registerSceneCommands} from "../model/sceneCommands";
import type {SceneCommands} from "../model/sceneCommands";
import {PREFAB_TAB_SCENES_REASON} from "../model/sceneDocuments";
import type {SceneDocuments} from "../model/sceneDocuments";
import {EXTERNAL_EDITOR_UNAVAILABLE_TEXT} from "./projectPreview";
import type {ProjectView} from "./projectView";
import type {SceneView} from "./sceneView";
import {SNAP_KIND_LABELS, snapStepChoices, snapStepText} from "../model/snapSteps";
import type {SnapStepChoice} from "../model/snapSteps";
import {DOCK_PANEL_KINDS, dockPanelKindOf} from "../project/dockPanelIds";
import type {DockPanelId, DockPanelKind} from "../project/dockPanelIds";
import {FILE_CATEGORY, NOT_A_SCENE_REASON, setStartSceneCommand} from "../model/startSceneCommand";
import {editingProblem, WAITING_REASON, WorkspaceCommandScope} from "../model/workspaceCommandScope";

export interface EditorCommandViews {
    readonly workspace: EditorWorkspace;
    readonly scene: SceneView;
    readonly hierarchy: HierarchyView;
    readonly project: ProjectView;
    readonly dataAssets: DataAssetsView;
}

export interface EditorCommandHost {
    readonly closeProject: (() => void) | undefined;

    views(): EditorCommandViews | undefined;

    showPanel(panel: DockPanelKind): void;

    panelOpen(panel: DockPanelId): boolean;

    closePanel(panel: DockPanelId): void;

    panelMaximized(panel: DockPanelId): boolean;

    toggleMaximized(panel: DockPanelId): void;

    addPanelBeside(panel: DockPanelId, besidePanel: DockPanelId): void;

    openSceneView(): void;

    panelFloating(panel: DockPanelId): boolean;

    panelHasOwnWindow(panel: DockPanelId): boolean;

    floatPanel(panel: DockPanelId): void;

    dockPanel(panel: DockPanelId): void;

    resetLayout(): void;

    gameViewAspect(): string;

    setGameViewAspect(id: string): void;

    textSelected(): boolean;

    entityKeysFocused(): boolean;

    toggleCommandPalette(): void;

    showKeyboardShortcuts(): void;

    openSceneChooser(): void;

    openProjectSettings(): void;

    buildUnavailableReason(): string | undefined;

    openBuildWindow(): void;

    openPreferences(): void;

    focusView(view: FocusableView): void;
}

export type FocusableView = "scene" | "game";

export interface DataAssetCreation {
    readonly folder: string;
    readonly typeName: string;
}

export interface DockPanelAddition {
    readonly panel: DockPanelId;
    readonly beside: DockPanelId;
}

export interface ProjectItem {
    readonly path: string;
    readonly kind: ProjectFileKind;
}

export interface ComponentTarget {
    readonly entities: readonly Entity[];
    readonly typeName: string;
    readonly first: EditorComponentDetails | undefined;
    readonly resettable: boolean;
}

export interface FileCommands {
    readonly newScene: Command<void>;
    readonly openScene: Command<void>;
    readonly openRecent: Command<string>;
    readonly clearRecent: Command<void>;
    readonly save: Command<void>;
    readonly saveAs: Command<void>;
    readonly saveAll: Command<void>;
    readonly setStartScene: Command<string | undefined>;
    readonly projectSettings: Command<void>;
    readonly build: Command<void>;
    readonly closeProject: Command<void>;
}

export interface AssetCommands {
    readonly createFolder: Command<string>;
    readonly createScene: Command<string>;
    readonly createPrefab: Command<string>;
    readonly createScript: Command<string>;
    readonly createDataAsset: Command<DataAssetCreation>;
    readonly createConfigAsset: Command<string>;
    readonly showInExplorer: Command<string>;
    readonly refresh: Command<void>;
    readonly open: Command<ProjectItem>;
    readonly openSceneAdditive: Command<string>;
    readonly addToScene: Command<string>;
    readonly rename: Command<string>;
    readonly duplicate: Command<readonly string[]>;
    readonly remove: Command<readonly string[]>;
    readonly importAseprite: Command<string | undefined>;
}

export interface PlayCommands {
    readonly play: Command<void>;
    readonly pause: Command<void>;
    readonly step: Command<void>;
    readonly previewTweens: Command<void>;
}

export interface ToolCommands {
    readonly tools: Readonly<Record<EditorTool, Command<void>>>;
    readonly handlePosition: Command<void>;
    readonly handleRotation: Command<void>;
    readonly snap: Command<void>;
    readonly snapStep: Command<SnapStepChoice>;
}

export interface ViewCommands {
    readonly views: Readonly<Record<FocusableView, Command<void>>>;
    readonly gameViewAspect: Command<string>;
    readonly gameViewOptions: Readonly<Record<GameViewOption, Command<void>>>;
}

export interface WindowCommands {
    readonly panels: Readonly<Record<DockPanelKind, Command<void>>>;
    readonly newSceneView: Command<void>;
    readonly closePanel: Command<DockPanelId>;
    readonly maximizePanel: Command<DockPanelId>;
    readonly addPanel: Command<DockPanelAddition>;
    readonly floatPanel: Command<DockPanelId>;
    readonly dockPanel: Command<DockPanelId>;
    readonly resetLayout: Command<void>;
}

export interface HelpCommands {
    readonly commandPalette: Command<void>;
    readonly keyboardShortcuts: Command<void>;
}

export interface ComponentCommands {
    readonly reset: Command<ComponentTarget>;
    readonly remove: Command<ComponentTarget>;
    readonly copyValues: Command<ComponentTarget>;
    readonly pasteValues: Command<ComponentTarget>;
    readonly extractImage: Command<ImageFieldTarget>;
    readonly inlinePattern: Command<ImageFieldTarget>;
}

export interface EditorCommands {
    readonly registry: CommandRegistry;
    readonly file: FileCommands;
    readonly scene: SceneCommands;
    readonly edit: EditCommands;
    readonly assets: AssetCommands;
    readonly entity: EntityCommands;
    readonly play: PlayCommands;
    readonly tools: ToolCommands;
    readonly view: ViewCommands;
    readonly window: WindowCommands;
    readonly help: HelpCommands;
    readonly component: ComponentCommands;
}

export const ASSETS_CATEGORY = "Assets";
export const PLAY_CATEGORY = "Play";
export const TOOLS_CATEGORY = "Tools";
export const SNAP_CATEGORY = "Snap";
export const VIEW_CATEGORY = "View";
export const GAME_VIEW_CATEGORY = "Game View";
export const WINDOW_CATEGORY = "Window";
export const HELP_CATEGORY = "Help";
export const COMPONENT_CATEGORY = "Component";
export const SHOW_IN_EXPLORER_UNAVAILABLE_REASON = "Show in Explorer needs the desktop app; a browser page cannot open the file manager";
export const NOTHING_SELECTED_IN_PROJECT_REASON = "No files are selected in the Project panel";
export const CLOSE_PROJECT_UNAVAILABLE_REASON = "This editor page cannot return to the start screen";
export const NO_RECENT_SCENES_REASON = "No recent scenes";
export const EXTRACT_ONE_ENTITY_REASON = "Select one entity; each inline image is extracted to its own file";
export const INLINE_ONE_ENTITY_REASON = "Select one entity; a pattern file is inlined into one entity at a time";
export const PANEL_CLOSED_REASON = "The panel is closed";
export const PANEL_ALREADY_OPEN_REASON = "The panel is already open";
export const PANEL_HAS_OWN_WINDOW_REASON = "The tab already has a window of its own";
export const PANEL_DOCKED_REASON = "The tab is already in the main window";
export const PREVIEW_TWEENS_LABEL = "Preview Tweens";
export const STOP_TWEEN_PREVIEW_LABEL = "Stop Preview";
export const NO_TWEEN_SELECTED_REASON = "Select an entity with a tween component to preview its tweens";
export const PREVIEW_WHILE_PLAYING_REASON = "Tweens preview only while editing; stop the game first";

const SAVE_WHILE_PLAYING_REASON = "The scene can only be saved while editing; stop the game first";
const SCENE_VIEW_HIDDEN_REASON = "The Scene view is hidden while the game view is maximized";
const NOT_RESETTABLE_REASON = "This component has required entity fields, so it has no default to reset to";
const NO_COMPONENT_VALUES_REASON = "Nothing to copy yet";
const NO_COPIED_VALUES_REASON = "No component values copied";
const HISTORY_PANEL: DockPanelKind = "history";
const OPEN_LABEL = "Open";
const OPEN_RECENT_LABEL = "Open Recent";
const ALREADY_OPEN_REASON = "This scene is already open";
const OPEN_IN_EDITOR_LABEL = "Open in Editor";
const VIEW_LABELS: Readonly<Record<FocusableView, string>> = {scene: "Focus Scene View", game: "Focus Game View"};
const VIEW_ORDER: readonly FocusableView[] = ["scene", "game"];
const TOOL_LABELS: Readonly<Record<EditorTool, string>> = {hand: "Hand", move: "Move", rotate: "Rotate", scale: "Scale"};
const TOOL_SHORTCUTS: Readonly<Record<EditorTool, string>> = {hand: "Q", move: "W", rotate: "E", scale: "R"};

function recordOf<K extends string, V>(keys: readonly K[], valueOf: (key: K) => V): Record<K, V> {
    return Object.fromEntries(keys.map(key => [key, valueOf(key)])) as Record<K, V>;
}

function setModeFromGesture(workspace: EditorWorkspace, mode: EditorMode): void {
    if (mode === "play") workspace.session.audio?.unlock();
    void workspace.setMode(mode);
}

function tweenPreviewProblem(workspace: EditorWorkspace): string | undefined {
    if (workspace.mode !== "edit") return PREVIEW_WHILE_PLAYING_REASON;
    if (workspace.tweenPreviewing) return undefined;
    return worldStoppedReason(workspace.worldStoppedError) ?? (workspace.selectionHasTween ? undefined : NO_TWEEN_SELECTED_REASON);
}

function additiveProblem(scenes: SceneDocuments, path: string): string | undefined {
    if (projectFileKind(path) !== "scene") return NOT_A_SCENE_REASON;
    if (scenes.activeTab.kind === "prefab") return PREFAB_TAB_SCENES_REASON;
    return scenes.tabs.tabHolding(path) === undefined ? undefined : ALREADY_OPEN_REASON;
}

export function registerEditorCommands(registry: CommandRegistry, host: EditorCommandHost): EditorCommands {
    const scope = new WorkspaceCommandScope(registry, () => host.views()?.workspace);
    const mounted = (): EditorCommandViews => {
        const views = host.views();
        if (views === undefined) throw new Error(WAITING_REASON);
        return views;
    };
    const blocked = (): string | undefined => scope.sessionProblem();
    const whenOpen = (problem: (views: EditorCommandViews) => string | undefined) => (): string | undefined => {
        const views = host.views();
        return scope.sessionProblem() ?? (views === undefined ? undefined : problem(views));
    };
    const currentFolder = (): string => host.views()?.project.currentFolder ?? ROOT_FOLDER_PATH;
    const selectedPaths = (): readonly string[] => host.views()?.project.selectedPaths ?? [];
    const shownPath = (): string => {
        const selected = selectedPaths();
        return selected[selected.length - 1] ?? currentFolder();
    };
    const playing = (): boolean => scope.playing();
    const action = (id: string, category: string, label: string, run: (views: EditorCommandViews) => void, extra: Partial<VoidCommandSpec> = {}): Command<void> =>
        registry.add({id, category, label, disabledReason: blocked, run: () => run(mounted()), ...extra});

    const editing = whenOpen(({workspace}) => editingProblem(workspace));
    const scenes = (): SceneDocuments => mounted().workspace.scenes;
    const file: FileCommands = {
        newScene: action("file.newScene", FILE_CATEGORY, "New Scene", ({workspace}) => void workspace.scenes.newScene(), {
            shortcuts: ["Ctrl+N"],
            disabledReason: editing,
            explainsWhenDisabled: playing,
        }),
        openScene: action("file.openScene", FILE_CATEGORY, "Open Scene…", () => host.openSceneChooser(), {
            shortcuts: ["Ctrl+O"],
            disabledReason: editing,
            explainsWhenDisabled: playing,
        }),
        openRecent: registry.addTargeted<string>({
            id: "file.openRecent", category: FILE_CATEGORY, label: OPEN_RECENT_LABEL,
            labelFor: path => `${OPEN_RECENT_LABEL}: ${path}`,
            choices: () => host.views()?.workspace.scenes.recentScenes() ?? [],
            disabledReason: () => editing(),
            run: path => void scenes().openRecent(path),
        }),
        clearRecent: action("file.clearRecentScenes", FILE_CATEGORY, "Clear Recent Scenes", ({workspace}) => {
            workspace.scenes.clearRecentScenes();
            registry.changed();
        }, {
            disabledReason: whenOpen(({workspace}) => workspace.scenes.recentScenes().length === 0 ? NO_RECENT_SCENES_REASON : undefined),
        }),
        save: action("file.save", FILE_CATEGORY, "Save", ({workspace, dataAssets}) => {
            if (dataAssets.hasFocus()) void dataAssets.save();
            else void workspace.scenes.save();
        }, {
            shortcuts: ["Ctrl+S"],
            inTextEntry: "allowed",
            disabledReason: whenOpen(({workspace, dataAssets}) => dataAssets.hasFocus() || workspace.recording ? undefined : SAVE_WHILE_PLAYING_REASON),
            explainsWhenDisabled: playing,
        }),
        saveAs: action("file.saveAs", FILE_CATEGORY, "Save As…", ({workspace}) => void workspace.scenes.saveAs(), {
            shortcuts: ["Ctrl+Shift+S"],
            disabledReason: whenOpen(({workspace}) => workspace.recording ? undefined : SAVE_WHILE_PLAYING_REASON),
            explainsWhenDisabled: playing,
        }),
        saveAll: action("file.saveAll", FILE_CATEGORY, "Save All", ({workspace, dataAssets}) => void (async () => {
            if (dataAssets.dirty) await dataAssets.save();
            await workspace.scenes.saveAll();
        })(), {
            disabledReason: whenOpen(({workspace}) => workspace.recording ? undefined : SAVE_WHILE_PLAYING_REASON),
            explainsWhenDisabled: playing,
        }),
        setStartScene: setStartSceneCommand(scope),
        projectSettings: action("file.projectSettings", FILE_CATEGORY, "Project Settings…", () => host.openProjectSettings()),
        build: action("file.build", FILE_CATEGORY, "Build…", () => host.openBuildWindow(), {
            shortcuts: ["Ctrl+Shift+B"],
            disabledReason: () => blocked() ?? host.buildUnavailableReason(),
        }),
        closeProject: registry.add({
            id: "file.closeProject",
            category: FILE_CATEGORY,
            label: "Close Project",
            disabledReason: () => host.closeProject === undefined ? CLOSE_PROJECT_UNAVAILABLE_REASON : undefined,
            run: () => host.closeProject?.(),
        }),
    };

    const scene = registerSceneCommands(scope);
    const edit = registerEditCommands(scope, {
        showHistory: {run: () => host.showPanel(HISTORY_PANEL)},
        frameSelection: {run: () => void mounted().scene.focusSelection()},
        openPreferences: {run: () => host.openPreferences()},
        beginRename: entity => mounted().hierarchy.beginRename(entity),
        textSelected: () => host.textSelected(),
        entityKeysFocused: () => host.entityKeysFocused(),
    });

    const assets: AssetCommands = {
        createFolder: registry.addTargeted<string>({
            id: "assets.createFolder", category: ASSETS_CATEGORY, label: "Create Folder", target: currentFolder, disabledReason: blocked,
            run: folder => void mounted().project.createFolder(folder),
        }),
        createScene: registry.addTargeted<string>({
            id: "assets.createScene", category: ASSETS_CATEGORY, label: "Create Scene", target: currentFolder, disabledReason: blocked,
            run: folder => void mounted().project.createScene(folder),
        }),
        createPrefab: registry.addTargeted<string>({
            id: "assets.createPrefab", category: ASSETS_CATEGORY, label: "Create Prefab", target: currentFolder, disabledReason: blocked,
            run: folder => void mounted().project.createPrefab(folder),
        }),
        createScript: registry.addTargeted<string>({
            id: "assets.createScript", category: ASSETS_CATEGORY, label: "Create Script", target: currentFolder, disabledReason: blocked,
            run: folder => void mounted().project.createScript(folder),
        }),
        createDataAsset: registry.addTargeted<DataAssetCreation>({
            id: "assets.createDataAsset", category: ASSETS_CATEGORY, label: "Create Data Asset",
            labelFor: creation => `Create ${creation.typeName} Data Asset`,
            choices: () => {
                const folder = currentFolder();
                return (host.views()?.workspace.dataAssetTypeNames() ?? []).map(typeName => ({folder, typeName}));
            },
            disabledReason: blocked,
            run: creation => void mounted().project.createDataAsset(creation.folder, creation.typeName),
        }),
        createConfigAsset: registry.addTargeted<string>({
            id: "assets.createConfigAsset", category: ASSETS_CATEGORY, label: "Create Config Asset", target: currentFolder, disabledReason: blocked,
            run: folder => void mounted().workspace.askAndCreateConfigAsset(folder),
        }),
        showInExplorer: registry.addTargeted<string>({
            id: "assets.showInExplorer", category: ASSETS_CATEGORY, label: "Show in Explorer", target: shownPath,
            disabledReason: () => blocked() ?? (mounted().workspace.session.files.showInFolder === undefined ? SHOW_IN_EXPLORER_UNAVAILABLE_REASON : undefined),
            run: path => void mounted().project.showInExplorer(path),
        }),
        refresh: action("assets.refresh", ASSETS_CATEGORY, "Refresh", ({project}) => void project.reload()),
        openSceneAdditive: registry.addTargeted<string>({
            id: "assets.openSceneAdditive", category: ASSETS_CATEGORY, label: "Open Scene Additive",
            disabledReason: path => editing() ?? additiveProblem(scenes(), path),
            run: path => void scenes().openSceneAdditive(path),
        }),
        open: registry.addTargeted<ProjectItem>({
            id: "assets.open", category: ASSETS_CATEGORY, label: OPEN_LABEL,
            labelFor: item => opensInEditor(item.kind) ? OPEN_LABEL : OPEN_IN_EDITOR_LABEL,
            disabledReason: item => blocked() ?? (opensInEditor(item.kind) || mounted().workspace.session.files.openExternally !== undefined ? undefined : EXTERNAL_EDITOR_UNAVAILABLE_TEXT),
            run: item => mounted().project.open(item.path, item.kind),
        }),
        addToScene: registry.addTargeted<string>({
            id: "assets.addToScene", category: ASSETS_CATEGORY, label: "Add to Scene", disabledReason: blocked,
            run: path => void mounted().workspace.instantiateAsset(path, {target: UNPARENT_TARGET}),
        }),
        rename: registry.addTargeted<string>({
            id: "assets.rename", category: ASSETS_CATEGORY, label: "Rename", disabledReason: blocked,
            run: path => void mounted().project.rename(path),
        }),
        duplicate: registry.addTargeted<readonly string[]>({
            id: "assets.duplicate", category: ASSETS_CATEGORY, label: "Duplicate", target: selectedPaths,
            labelFor: paths => paths.length > 1 ? `Duplicate ${paths.length} items` : "Duplicate",
            disabledReason: paths => blocked() ?? (paths.length === 0 ? NOTHING_SELECTED_IN_PROJECT_REASON : undefined),
            run: paths => void mounted().project.duplicate(paths),
        }),
        remove: registry.addTargeted<readonly string[]>({
            id: "assets.delete", category: ASSETS_CATEGORY, label: "Delete", target: selectedPaths,
            labelFor: paths => paths.length > 1 ? `Delete ${paths.length} items` : "Delete",
            disabledReason: paths => blocked() ?? (paths.length === 0 ? NOTHING_SELECTED_IN_PROJECT_REASON : undefined),
            run: paths => void mounted().project.remove(paths),
        }),
        importAseprite: registry.addTargeted<string | undefined>({
            id: "assets.importAseprite", category: ASSETS_CATEGORY, label: IMPORT_ASEPRITE_LABEL,
            target: () => {
                const selected = selectedPaths();
                return selected[selected.length - 1];
            },
            disabledReason: path => blocked() ?? (path === undefined ? NOTHING_SELECTED_IN_PROJECT_REASON : asepriteImportProblem(path)),
            run: path => {
                if (path !== undefined) void mounted().project.importAsepriteAnimation(path);
            },
        }),
    };

    const entity = registerEntityCommands(scope);

    const play: PlayCommands = {
        play: action(PLAY_COMMAND_ID, PLAY_CATEGORY, PLAY_LABEL, ({workspace}) => setModeFromGesture(workspace, playToggleTarget(workspace.mode)), {
            labelFor: () => playToggleLabel(host.views()?.workspace.mode ?? "edit"),
            shortcuts: [PLAY_SHORTCUT],
            checked: () => (host.views()?.workspace.mode ?? "edit") !== "edit",
            disabledReason: whenOpen(({workspace}) => playToggleProblem(workspace.mode, workspace.worldStoppedError)),
        }),
        pause: action(PAUSE_COMMAND_ID, PLAY_CATEGORY, PAUSE_LABEL, ({workspace}) => setModeFromGesture(workspace, pauseToggleTarget(workspace.mode)), {
            checked: () => host.views()?.workspace.mode === "paused",
            disabledReason: whenOpen(({workspace}) => worldStoppedReason(workspace.worldStoppedError)),
        }),
        step: action(STEP_COMMAND_ID, PLAY_CATEGORY, STEP_LABEL, ({workspace}) => void workspace.step(), {
            disabledReason: whenOpen(({workspace}) => worldStoppedReason(workspace.worldStoppedError)),
        }),
        previewTweens: action("tween.preview", PLAY_CATEGORY, PREVIEW_TWEENS_LABEL, ({workspace}) => void workspace.toggleTweenPreview(), {
            labelFor: () => host.views()?.workspace.tweenPreviewing === true ? STOP_TWEEN_PREVIEW_LABEL : PREVIEW_TWEENS_LABEL,
            shortcuts: ["Ctrl+Alt+P"],
            checked: () => host.views()?.workspace.tweenPreviewing === true,
            disabledReason: whenOpen(({workspace}) => tweenPreviewProblem(workspace)),
            explainsWhenDisabled: playing,
        }),
    };

    const tools: ToolCommands = {
        tools: recordOf(EDITOR_TOOLS, tool => action(`tools.${tool}`, TOOLS_CATEGORY, TOOL_LABELS[tool], ({workspace}) => workspace.setTool(tool), {
            shortcuts: [TOOL_SHORTCUTS[tool]],
            checked: () => host.views()?.workspace.tool === tool,
            yieldsKey: () => host.views()?.scene.capturesKeys === true,
        })),
        handlePosition: action("tools.togglePivotCenter", TOOLS_CATEGORY, "Toggle Pivot/Center", ({workspace}) => workspace.setHandleModes(withHandlePositionToggled(workspace.handleModes))),
        handleRotation: action("tools.toggleLocalGlobal", TOOLS_CATEGORY, "Toggle Local/Global Handles", ({workspace}) => workspace.setHandleModes(withHandleRotationToggled(workspace.handleModes)), {
            disabledReason: whenOpen(({workspace, scene}) => handleRotationProblem(workspace.tool, scene.selectionRotated)),
        }),
        snap: action("tools.toggleSnap", SNAP_CATEGORY, "Snap", ({workspace}) => workspace.setSnapEnabled(!workspace.snapEnabled), {
            checked: () => host.views()?.workspace.snapEnabled === true,
        }),
        snapStep: registry.addTargeted<SnapStepChoice>({
            id: "tools.snapStep", category: SNAP_CATEGORY, label: "Snap Step",
            labelFor: choice => `${SNAP_KIND_LABELS[choice.kind]} step ${snapStepText(choice)}`,
            choices: snapStepChoices,
            checked: choice => host.views()?.workspace.snapSteps[choice.kind] === choice.step,
            disabledReason: blocked,
            run: choice => mounted().workspace.setSnapStep(choice),
        }),
    };

    const view: ViewCommands = {
        views: recordOf(VIEW_ORDER, shown => action(`view.${shown}`, VIEW_CATEGORY, VIEW_LABELS[shown], () => host.focusView(shown), {
            disabledReason: whenOpen(({workspace}) => shown === "scene" && !workspace.sceneViewShown ? SCENE_VIEW_HIDDEN_REASON : undefined),
        })),
        gameViewAspect: registry.addTargeted<string>({
            id: "view.gameViewAspect", category: GAME_VIEW_CATEGORY, label: "Aspect",
            labelFor: id => `Aspect ${gameViewAspectOf(id).label}`,
            choices: () => GAME_VIEW_ASPECTS.map(aspect => aspect.id),
            checked: id => host.gameViewAspect() === id,
            run: id => host.setGameViewAspect(id),
        }),
        gameViewOptions: recordOf(GAME_VIEW_OPTIONS, option => action(`view.${option}`, GAME_VIEW_CATEGORY, GAME_VIEW_OPTION_LABELS[option], ({workspace}) => {
            workspace.setGameViewOption({option, enabled: !workspace.gameViewOptions[option]});
        }, {
            checked: () => host.views()?.workspace.gameViewOptions[option] === true,
        })),
    };

    const openPanelProblem = (panel: DockPanelId): string | undefined => host.panelOpen(panel) ? undefined : PANEL_CLOSED_REASON;
    const windowCommands: WindowCommands = {
        panels: recordOf(DOCK_PANEL_KINDS, panel => registry.add({
            id: `window.${panel}`,
            category: WINDOW_CATEGORY,
            label: DOCK_PANEL_TITLES[panel],
            run: () => host.showPanel(panel),
        })),
        newSceneView: registry.add({id: "window.newSceneView", category: WINDOW_CATEGORY, label: "New Scene View", run: () => host.openSceneView()}),
        closePanel: registry.addTargeted<DockPanelId>({
            id: "window.closeTab", category: WINDOW_CATEGORY, label: "Close Tab",
            disabledReason: openPanelProblem,
            run: panel => host.closePanel(panel),
        }),
        maximizePanel: registry.addTargeted<DockPanelId>({
            id: "window.maximize", category: WINDOW_CATEGORY, label: "Maximize",
            checked: panel => host.panelMaximized(panel),
            disabledReason: openPanelProblem,
            run: panel => host.toggleMaximized(panel),
        }),
        addPanel: registry.addTargeted<DockPanelAddition>({
            id: "window.addTab", category: WINDOW_CATEGORY, label: "Add Tab",
            labelFor: addition => DOCK_PANEL_TITLES[dockPanelKindOf(addition.panel)],
            disabledReason: addition => host.panelOpen(addition.panel) ? PANEL_ALREADY_OPEN_REASON : openPanelProblem(addition.beside),
            run: addition => host.addPanelBeside(addition.panel, addition.beside),
        }),
        floatPanel: registry.addTargeted<DockPanelId>({
            id: "window.floatTab", category: WINDOW_CATEGORY, label: "Float Tab",
            disabledReason: panel => openPanelProblem(panel) ?? (host.panelHasOwnWindow(panel) ? PANEL_HAS_OWN_WINDOW_REASON : undefined),
            run: panel => host.floatPanel(panel),
        }),
        dockPanel: registry.addTargeted<DockPanelId>({
            id: "window.dockTab", category: WINDOW_CATEGORY, label: "Dock Tab",
            disabledReason: panel => openPanelProblem(panel) ?? (host.panelFloating(panel) ? undefined : PANEL_DOCKED_REASON),
            run: panel => host.dockPanel(panel),
        }),
        resetLayout: registry.add({id: "window.resetLayout", category: WINDOW_CATEGORY, label: "Reset Layout", run: () => host.resetLayout()}),
    };

    const help: HelpCommands = {
        commandPalette: registry.add({id: "help.commandPalette", category: HELP_CATEGORY, label: "Command Palette…", shortcuts: ["Ctrl+Shift+P"], inTextEntry: "allowed", run: () => host.toggleCommandPalette()}),
        keyboardShortcuts: registry.add({id: "help.keyboardShortcuts", category: HELP_CATEGORY, label: "Keyboard Shortcuts", run: () => host.showKeyboardShortcuts()}),
    };

    const component: ComponentCommands = {
        reset: registry.addTargeted<ComponentTarget>({
            id: "component.reset", category: COMPONENT_CATEGORY, label: "Reset",
            disabledReason: target => blocked() ?? (target.resettable ? undefined : NOT_RESETTABLE_REASON),
            run: target => void mounted().workspace.resetComponent(target.entities, target.typeName),
        }),
        remove: registry.addTargeted<ComponentTarget>({
            id: "component.remove", category: COMPONENT_CATEGORY, label: "Remove Component", disabledReason: blocked,
            run: target => void mounted().workspace.removeComponent(target.entities, target.typeName),
        }),
        copyValues: registry.addTargeted<ComponentTarget>({
            id: "component.copyValues", category: COMPONENT_CATEGORY, label: "Copy Component Values",
            disabledReason: target => blocked() ?? (target.first === undefined ? NO_COMPONENT_VALUES_REASON : undefined),
            run: target => {
                if (target.first !== undefined) mounted().workspace.copyComponentValues(target.first);
            },
        }),
        pasteValues: registry.addTargeted<ComponentTarget>({
            id: "component.pasteValues", category: COMPONENT_CATEGORY, label: "Paste Component Values",
            disabledReason: target => {
                const problem = blocked();
                if (problem !== undefined) return problem;
                const copied = mounted().workspace.componentClipboard;
                if (copied === undefined) return NO_COPIED_VALUES_REASON;
                return copied.typeName === target.typeName ? undefined : `The copied values are for ${copied.typeName}`;
            },
            run: target => void mounted().workspace.pasteComponentValues(target.entities, target.typeName),
        }),
        extractImage: registry.addTargeted<ImageFieldTarget>({
            id: "component.extractImage", category: COMPONENT_CATEGORY, label: "Extract to File…",
            labelFor: target => `Extract ${target.key} to File…`,
            disabledReason: target => blocked() ?? editingProblem(mounted().workspace) ?? (target.entities.length === 1 ? undefined : EXTRACT_ONE_ENTITY_REASON),
            run: target => void mounted().workspace.extractInlineImage(target.entities[0], target.typeName, target.key),
        }),
        inlinePattern: registry.addTargeted<ImageFieldTarget>({
            id: "component.inlinePattern", category: COMPONENT_CATEGORY, label: "Inline Pattern File",
            labelFor: target => `Inline ${target.key} Pattern File`,
            disabledReason: target => blocked() ?? editingProblem(mounted().workspace) ?? (target.entities.length === 1 ? undefined : INLINE_ONE_ENTITY_REASON),
            run: target => void mounted().workspace.inlinePatternFile(target.entities[0], target.typeName, target.key),
        }),
    };

    return {registry, file, scene, edit, assets, entity, play, tools, view, window: windowCommands, help, component};
}
