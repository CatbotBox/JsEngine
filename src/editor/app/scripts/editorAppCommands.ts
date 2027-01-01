import type {Entity} from "@jsengine/engine/core";
import {registerAssetCommands} from "../../model/assetCommands";
import {registerBlueprintCommands} from "../../model/blueprints";
import type {BlueprintCommands} from "../../model/blueprints";
import type {AssetCommands, ProjectOperations} from "../../model/assetCommands";
import {CommandRegistry} from "../../model/commandRegistry";
import type {Command} from "../../model/commandRegistry";
import {registerComponentCommands} from "../../model/componentCommands";
import type {ComponentCommands} from "../../model/componentCommands";
import {registerEditCommands} from "../../model/editCommands";
import type {EditCommands} from "../../model/editCommands";
import type {EditorCommands} from "../../model/editorCommandSet";
import type {EditorWorkspace} from "../../model/editorWorkspace";
import {registerEntityCommands} from "../../model/entityCommands";
import type {EntityCommands} from "../../model/entityCommands";
import type {DataAssetsPanel} from "../../model/dataAssetsPanel";
import {registerFileCommands} from "../../model/fileCommands";
import type {FileCommandHooks, FileCommands} from "../../model/fileCommands";
import {registerGameTargetCommand} from "../../model/gameTargetCommand";
import type {GameTargetCommand, GameTargetCommandOptions} from "../../model/gameTargetCommand";
import {registerHelpCommands} from "../../model/helpCommands";
import type {HelpCommands} from "../../model/helpCommands";
import {registerParticleCommands} from "../../model/particleCommands";
import type {ParticleCommands} from "../../model/particleCommands";
import {registerPlayCommands} from "../../model/playCommands";
import type {PlayCommands, PlayControls} from "../../model/playCommands";
import {registerPrefabCommands} from "../../model/prefabCommands";
import {FILE_CATEGORY} from "../../model/startSceneCommand";
import type {PrefabCommands} from "../../model/prefabCommands";
import {registerSceneCommands} from "../../model/sceneCommands";
import type {SceneCommands} from "../../model/sceneCommands";
import {registerTileCommands} from "../../model/tileCommands";
import type {TileCommands} from "../../model/tileCommands";
import {registerToolCommands} from "../../model/toolCommands";
import type {ToolCommands} from "../../model/toolCommands";
import {registerViewCommands} from "../../model/viewCommands";
import type {GameViewAspectHost, ViewCommands} from "../../model/viewCommands";
import {registerWindowCommands} from "../../model/windowCommands";
import type {WindowCommands} from "../../model/windowCommands";
import {registerPairAgainCommand} from "../../model/serverTrouble";
import type {ServerTroubleCommandHost} from "../../model/serverTrouble";
import {registerWorldTroubleCommands} from "../../model/worldTrouble";
import type {WorldTroubleCommands, WorldTroubleControls} from "../../model/worldTrouble";
import {WorkspaceCommandScope} from "../../model/workspaceCommandScope";
import type {DockPanelKind} from "../../project/dockPanelIds";
import {appOtherDocuments} from "./appOtherDocuments";
import type {EditorAppBlueprints} from "./editorAppBlueprints";
import type {EditorAppUiHooks} from "./editorAppUi";
import {RefusedRename} from "./refusedRename";
import type {EditorAppSceneViews} from "./sceneViews";

const QUIT_COMMAND = {id: "file.quit", category: FILE_CATEGORY, label: "Quit", shortcuts: ["Ctrl+Q"], inTextEntry: "allowed"} as const;
const NO_TEXT_SELECTION = false;
const ENTITY_KEYS_FOCUSED = true;
const HISTORY_PANEL: DockPanelKind = "history";
const ASSETS_PANEL: DockPanelKind = "assets";

export type ProjectExporting = Pick<FileCommandHooks, "exportZip" | "exportZipProblem" | "exportWebsite" | "exportWebsiteProblem" | "offersWebsite" | "runProjectCode" | "offersProjectCode">;

export interface EditorAppCommandSources {
    workspaceOrNone(): EditorWorkspace | undefined;

    projectOrNone(): ProjectOperations | undefined;

    dataAssetsOrNone(): DataAssetsPanel | undefined;

    play(): PlayControls;

    worldTroubleOrNone(): WorldTroubleControls | undefined;

    buildUnavailableReason(): string | undefined;

    closeProject(): void;

    closeProjectProblem(): string | undefined;

    readonly exporting: ProjectExporting;
    readonly serverTrouble: ServerTroubleCommandHost;
    readonly gameViewAspect: GameViewAspectHost;
    readonly gameTarget: GameTargetCommandOptions;
    readonly sceneViews: EditorAppSceneViews;
    readonly blueprints: EditorAppBlueprints;
}

export class EditorAppCommands implements EditorCommands {
    public readonly registry = new CommandRegistry();
    public readonly file: FileCommands;
    public readonly scene: SceneCommands;
    public readonly edit: EditCommands;
    public readonly assets: AssetCommands;
    public readonly entity: EntityCommands;
    public readonly play: PlayCommands;
    public readonly particles: ParticleCommands;
    public readonly worldTrouble: WorldTroubleCommands;
    public readonly pairAgain: Command<void>;
    public readonly tiles: TileCommands;
    public readonly tools: ToolCommands;
    public readonly view: ViewCommands;
    public readonly window: WindowCommands;
    public readonly help: HelpCommands;
    public readonly component: ComponentCommands;
    public readonly prefab: PrefabCommands;
    public readonly quit: Command<void>;
    public readonly gameTarget: GameTargetCommand;
    public readonly blueprint: BlueprintCommands;
    public readonly refusedRename = new RefusedRename();
    public renameRequest: Entity | undefined = undefined;
    public entityKeysFocused = ENTITY_KEYS_FOCUSED;

    public constructor(sources: EditorAppCommandSources, ui: EditorAppUiHooks) {
        const scope = new WorkspaceCommandScope(this.registry, () => sources.workspaceOrNone());
        this.file = registerFileCommands(scope, {
            openSceneChooser: () => ui.openDialog("sceneChooser"),
            saveAs: () => void sources.workspaceOrNone()?.scenes.saveAs(),
            openProjectSettings: () => ui.openDialog("projectSettings"),
            openBuildWindow: () => ui.openDialog("build"),
            closeProject: () => sources.closeProject(),
            exportZip: () => sources.exporting.exportZip(),
            exportZipProblem: () => sources.exporting.exportZipProblem(),
            exportWebsite: () => sources.exporting.exportWebsite(),
            exportWebsiteProblem: () => sources.exporting.exportWebsiteProblem(),
            offersWebsite: () => sources.exporting.offersWebsite(),
            runProjectCode: () => sources.exporting.runProjectCode(),
            offersProjectCode: () => sources.exporting.offersProjectCode(),
            closeProjectProblem: () => sources.closeProjectProblem(),
            otherDocuments: appOtherDocuments(() => ui.panelFocused(ASSETS_PANEL), () => sources.dataAssetsOrNone(), sources.blueprints),
            buildUnavailableReason: () => sources.buildUnavailableReason(),
        });
        this.scene = registerSceneCommands(scope);
        this.edit = registerEditCommands(scope, {
            showHistory: () => ui.showPanel(HISTORY_PANEL),
            frameSelection: () => void sources.sceneViews.focusSelection(),
            openPreferences: () => ui.openDialog("preferences"),
            beginRename: entity => this.renameRequest = entity,
            textSelected: () => NO_TEXT_SELECTION,
            entityKeysFocused: () => this.entityKeysFocused,
            focusedUndo: () => sources.blueprints.focusedUndo(),
        });
        this.assets = registerAssetCommands(scope, () => sources.projectOrNone());
        this.entity = registerEntityCommands(scope);
        this.play = registerPlayCommands(scope, () => sources.play());
        this.particles = registerParticleCommands(scope);
        this.worldTrouble = registerWorldTroubleCommands(this.registry, () => sources.worldTroubleOrNone());
        this.pairAgain = registerPairAgainCommand(this.registry, sources.serverTrouble);
        this.tiles = registerTileCommands(scope);
        this.tools = registerToolCommands(scope, {capturesKeys: () => sources.sceneViews.capturesKeys, selectionRotated: () => sources.sceneViews.selectionRotated});
        this.view = registerViewCommands(scope, {
            focusView: view => view === "scene" ? ui.focusSceneView() : ui.focusGameView(),
            aspect: sources.gameViewAspect,
        });
        this.window = registerWindowCommands(this.registry, {
            newSceneView: () => ui.newSceneView(),
            maximizing: ui,
            floating: ui.floating,
            showPanel: panel => ui.showPanel(panel),
            panelOpen: panel => ui.panelOpen(panel),
            closePanel: panel => ui.closePanel(panel),
            addPanelBeside: (panel, besidePanel) => ui.addPanelBeside(panel, besidePanel),
            resetLayout: () => ui.resetLayout(),
        });
        this.help = registerHelpCommands(this.registry, {toggleCommandPalette: () => ui.toggleCommandPalette(), showKeyboardShortcuts: () => ui.openDialog("shortcuts")});
        this.component = registerComponentCommands(scope);
        this.prefab = registerPrefabCommands(scope);
        this.quit = this.registry.add({...QUIT_COMMAND, disabledReason: () => ui.quitUnavailableReason(), run: () => ui.quit()});
        this.gameTarget = registerGameTargetCommand(this.registry, sources.gameTarget);
        this.blueprint = registerBlueprintCommands(this.registry, sources.blueprints);
    }
}
