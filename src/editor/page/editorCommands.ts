import type {CommandRegistry} from "../model/commandRegistry";
import {registerAssetCommands} from "../model/assetCommands";
import type {DataAssetsView} from "./dataAssetsView";
import type {EditorCommands} from "../model/editorCommandSet";
import type {EditorWorkspace} from "../model/editorWorkspace";
import {registerComponentCommands} from "../model/componentCommands";
import {registerEditCommands} from "../model/editCommands";
import {registerEntityCommands} from "../model/entityCommands";
import {registerFileCommands} from "../model/fileCommands";
import type {OtherDocuments} from "../model/fileCommands";
import {registerHelpCommands} from "../model/helpCommands";
import type {HierarchyView} from "./hierarchyView";
import {registerPlayCommands} from "../model/playCommands";
import {registerPrefabCommands} from "../model/prefabCommands";
import {registerSceneCommands} from "../model/sceneCommands";
import type {ProjectView} from "./projectView";
import type {SceneView} from "./sceneView";
import {registerToolCommands} from "../model/toolCommands";
import {registerViewCommands} from "../model/viewCommands";
import type {FocusableView} from "../model/viewCommands";
import {registerWindowCommands} from "../model/windowCommands";
import type {DockPanelId, DockPanelKind} from "../project/dockPanelIds";
import {WAITING_REASON, WorkspaceCommandScope} from "../model/workspaceCommandScope";
import {WorkspacePlayControls} from "../model/workspacePlayControls";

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

const HISTORY_PANEL: DockPanelKind = "history";
const NO_UNAVAILABLE_OPTIONS = new Map();

function dataAssetDocuments(mounted: () => EditorCommandViews): OtherDocuments {
    return {
        focused: () => mounted().dataAssets.hasFocus(),
        dirty: () => mounted().dataAssets.dirty,
        save: () => mounted().dataAssets.save(),
    };
}

export function registerEditorCommands(registry: CommandRegistry, host: EditorCommandHost): EditorCommands {
    const scope = new WorkspaceCommandScope(registry, () => host.views()?.workspace);
    const mounted = (): EditorCommandViews => {
        const views = host.views();
        if (views === undefined) throw new Error(WAITING_REASON);
        return views;
    };
    const closeProject = host.closeProject;
    const file = registerFileCommands(scope, {
        openSceneChooser: {run: () => host.openSceneChooser()},
        saveAs: {run: () => void mounted().workspace.scenes.saveAs()},
        projectSettings: {run: () => host.openProjectSettings()},
        build: {run: () => host.openBuildWindow()},
        closeProject: closeProject === undefined ? undefined : {run: closeProject},
        otherDocuments: dataAssetDocuments(mounted),
        buildUnavailableReason: () => host.buildUnavailableReason(),
    });
    const scene = registerSceneCommands(scope);
    const edit = registerEditCommands(scope, {
        showHistory: {run: () => host.showPanel(HISTORY_PANEL)},
        frameSelection: {run: () => void mounted().scene.focusSelection()},
        openPreferences: {run: () => host.openPreferences()},
        beginRename: entity => mounted().hierarchy.beginRename(entity),
        textSelected: () => host.textSelected(),
        entityKeysFocused: () => host.entityKeysFocused(),
    });
    const assets = registerAssetCommands(scope, () => host.views()?.project.panel);
    const entity = registerEntityCommands(scope);
    const playControls = new WorkspacePlayControls(scope);
    const play = registerPlayCommands(scope, () => playControls);
    const tools = registerToolCommands(scope, {
        capturesKeys: () => host.views()?.scene.capturesKeys === true,
        selectionRotated: () => mounted().scene.selectionRotated,
    });
    const view = registerViewCommands(scope, {
        focusView: {scene: {run: () => host.focusView("scene")}, game: {run: () => host.focusView("game")}},
        aspect: host,
        unavailableOptions: NO_UNAVAILABLE_OPTIONS,
    });
    const windowCommands = registerWindowCommands(registry, {
        newSceneView: {run: () => host.openSceneView()},
        maximizing: host,
        floating: host,
        showPanel: panel => host.showPanel(panel),
        panelOpen: panel => host.panelOpen(panel),
        closePanel: panel => host.closePanel(panel),
        addPanelBeside: (panel, besidePanel) => host.addPanelBeside(panel, besidePanel),
        resetLayout: () => host.resetLayout(),
    });
    const help = registerHelpCommands(registry, {
        toggleCommandPalette: {run: () => host.toggleCommandPalette()},
        showKeyboardShortcuts: {run: () => host.showKeyboardShortcuts()},
    });
    const component = registerComponentCommands(scope);
    const prefab = registerPrefabCommands(scope);
    return {registry, file, scene, edit, assets, entity, play, tools, view, window: windowCommands, help, component, prefab};
}
