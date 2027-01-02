import {Resource} from "@jsengine/engine/core";
import type {EditorConsoleLevel, EditorEvent, EditorRequest, EditorResultOf} from "../../editorProtocol";
import type {ChangeKeeping} from "../../model/changeKeeping";
import type {DataAssetsPanel} from "../../model/dataAssetsPanel";
import type {EditorNoticeLevel, EditorPlaySessions, EntityRemap} from "../../model/editorSession";
import type {EditorStorage} from "../../model/editorStorage";
import type {EditorWorkspace} from "../../model/editorWorkspace";
import {FileTypeIcons} from "../../model/fileTypeIcons";
import {GameCodeReport} from "../../model/gameCodeReport";
import type {KeptProjectSettings} from "../../model/keptChanges";
import {MemoryEditorStorage} from "../../model/memoryEditorStorage";
import {NO_CLIENT, ProjectSessionGameView} from "../../model/projectGameView";
import type {ProjectGameView} from "../../model/projectGameView";
import type {ProjectClientView} from "../../model/projectClientViews";
import type {ProjectPanel} from "../../model/projectPanel";
import {QUITTING} from "../../model/projectClosing";
import {ProjectPlay} from "../../model/projectPlay";
import type {HostFileAccess} from "../../model/projectLibraryModel";
import type {ProjectOpener, ProjectStart} from "../../model/projectStart";
import {PROJECT_WORLD_NOT_RUNNING} from "../../model/projectPlayWorld";
import type {ProjectPlayWorld, ProjectWorldChange} from "../../model/projectPlayWorld";
import type {ProjectSettingsModel} from "../../model/projectSettingsModel";
import {ProjectWorldConsole} from "../../model/projectWorldConsole";
import {ProjectWorldInput} from "../../model/projectWorldInput";
import type {ProjectWorldSession} from "../../model/projectWorldSession";
import {ProjectWorldWorkspace} from "../../model/projectWorldWorkspace";
import type {StackMapper} from "../../model/stackMapper";
import {StoredGameViewAspect} from "../../model/storedGameViewAspect";
import {EditorAppBlueprints} from "./editorAppBlueprints";
import {EditorAppCode} from "./editorAppCode";
import {EditorAppCommands} from "./editorAppCommands";
import {EditorAppDialogs} from "./editorAppDialogs";
import {EditorAppNotices} from "./editorAppNotices";
import {EditorAppPrompts} from "./editorAppPrompts";
import {EditorAppUi} from "./editorAppUi";
import {CommandPaletteChoices} from "./paletteChoices";
import {closeEditorAppProject, closeProjectProblemOf, confirmLeavingEditorAppProject} from "./projectClosing";
import {projectExportingOf} from "./projectExporting";
import {failingProjectOpener} from "./projectSessionOpening";
import {gameTargetOptionsOf} from "./projectTargets";
import {EditorAppSceneViews} from "./sceneViews";
import {EditorAppUiViews} from "./uiViews";
import {NO_PROJECT_WORLD_HOST_STATUS} from "./projectStatus";
import {errorText} from "@jsengine/engine/debugging";

export type EditorAppProjectSession = Pick<ProjectWorldSession,
    "running" | "request" | "frames" | "sceneViews" | "sendInput" | "dispose" | "editorSessionOver" | "services" | "gameTarget" | "pixelScale" | "switchTarget" | "textInput" | "playSessions" | "clientViews" | "networkPlaySettings" | "hostedWorker" | "trouble" | "restart" | "keepWaiting" | "serverTrouble" | "pairAgain" | "withoutCode" | "codeErrors">;

const NO_REMAP: EntityRemap = new Map();
const NO_WORKSPACE = undefined;
const NO_CLIENT_VIEWS: readonly ProjectClientView[] = [];

export class EditorAppProject extends Resource implements ProjectPlayWorld {
    public readonly console = new ProjectWorldConsole(Date.now);
    public readonly notices = new EditorAppNotices();
    public readonly gameCode = new GameCodeReport({
        log: (level, text) => this.log(level, text),
        toast: (level, text) => this.notices.add(level, text),
        notice: (level, text) => this.notice(level, text),
    });
    public readonly play = new ProjectPlay(this, (level, text) => this.notice(level, text), () => this.workspaceHost.whenSceneKept());
    public readonly gameInput = new ProjectWorldInput();
    public readonly prompts = new EditorAppPrompts();
    public readonly dialogs = new EditorAppDialogs();
    public hostFiles: HostFileAccess | undefined = undefined;
    public storage: EditorStorage = new MemoryEditorStorage();
    public readonly sceneViews = new EditorAppSceneViews(() => this.storage, () => performance.now());
    public readonly uiView = new EditorAppUiViews(() => performance.now());
    public readonly gameViewAspect = new StoredGameViewAspect(() => this.storage);
    public readonly fileIcons = new FileTypeIcons(() => this.storage);
    public readonly ui: EditorAppUi = new EditorAppUi(() => this.palette, this.dialogs, this.sceneViews, () => confirmLeavingEditorAppProject(this, QUITTING));
    public opener: ProjectOpener = failingProjectOpener(NO_PROJECT_WORLD_HOST_STATUS);
    public readonly workspaceHost = new ProjectWorldWorkspace({
        storage: {read: key => this.storage.read(key), write: (key, value) => this.storage.write(key, value)},
        prompts: this.prompts,
        consoleLog: this.console.log,
    });
    public readonly blueprints: EditorAppBlueprints = new EditorAppBlueprints(() => this.session?.services, this, (level, text) => this.notice(level, text));
    public readonly code = new EditorAppCode();
    public readonly commands: EditorAppCommands = new EditorAppCommands({
        workspaceOrNone: () => this.workspace,
        projectOrNone: () => this.projectPanel,
        dataAssetsOrNone: () => this.dataAssets,
        play: () => this.play,
        worldTroubleOrNone: () => this.session,
        serverTrouble: {prompts: this.prompts, controlsOrNone: () => this.session, notice: (level, text) => this.notice(level, text)},
        buildUnavailableReason: () => this.session?.services?.buildUnavailableReason,
        codeBroken: () => this.session?.codeErrors !== undefined,
        closeProject: () => void closeEditorAppProject(this),
        closeProjectProblem: () => closeProjectProblemOf(this),
        exporting: projectExportingOf(this),
        gameViewAspect: this.gameViewAspect,
        gameTarget: gameTargetOptionsOf(this),
        sceneViews: this.sceneViews,
        blueprints: this.blueprints,
        code: this.code,
    }, this.ui);
    public readonly palette: CommandPaletteChoices = new CommandPaletteChoices(this.commands.registry);
    public session: EditorAppProjectSession | undefined = undefined;
    public projectPanel: ProjectPanel | undefined = undefined;
    public dataAssets: DataAssetsPanel | undefined = undefined;
    public projectSettings: ProjectSettingsModel | undefined = undefined;
    public keptSettings: KeptProjectSettings | undefined = undefined;
    public changeKeeping: ChangeKeeping | undefined = undefined;
    public sharedOriginOrNone: string | undefined = undefined;
    public stackMapper: StackMapper | undefined = undefined;
    public start: ProjectStart | undefined = undefined;
    private _sessionGameView: ProjectSessionGameView | undefined = undefined;

    public get running(): boolean {
        return this.session?.running === true;
    }

    public get workspace(): EditorWorkspace | undefined {
        return this.workspaceHost.workspace;
    }

    public get playSessions(): EditorPlaySessions | undefined {
        return this.session?.playSessions;
    }

    public gameViewOf(client: number): ProjectGameView | undefined {
        const session = this.session;
        if (session === undefined) return undefined;
        if (client !== NO_CLIENT) return session.clientViews.views.find(view => view.client === client);
        if (this._sessionGameView?.session !== session) this._sessionGameView = new ProjectSessionGameView(session, this.gameInput);
        return this._sessionGameView;
    }

    public forEachGameView(visit: (view: ProjectGameView) => void): void {
        const main = this.gameViewOf(NO_CLIENT);
        if (main === undefined) return;
        visit(main);
        for (const client of this.session?.clientViews.views ?? NO_CLIENT_VIEWS) visit(client);
    }

    public request<R extends EditorRequest>(request: R): Promise<EditorResultOf<R>> {
        const session = this.session;
        return session === undefined ? Promise.reject(new Error(PROJECT_WORLD_NOT_RUNNING)) : session.request(request);
    }

    public notice(level: EditorNoticeLevel, text: string): void {
        const workspace = this.workspace;
        if (workspace !== undefined && !workspace.closed) {
            workspace.notice(level, text);
            return;
        }
        this.console.notice(level, text);
        this.notices.add(level, text);
    }

    public receive(event: EditorEvent): void {
        if (this.workspace === undefined) this.console.receive(event);
        this.play.receive(event);
        this.workspaceHost.receive(event);
        this.blueprints.debug.session.receive(event);
    }

    public worldChanged(change: ProjectWorldChange, remap: EntityRemap = NO_REMAP): Promise<void> {
        this.play.worldChanged(change);
        this.gameInput.worldChanged();
        this.blueprints.debug.session.worldChanged(change, remap);
        const session = this.session?.editorSessionOver(this.workspaceHost.events);
        const changed = this.workspaceHost.sessionChanged(change, session, remap).then(() => this.sceneViews.resendCameras(), error => this.notice("error", errorText(error)));
        this.notices.follow(this.workspace);
        return changed;
    }

    public get keptChangesKey(): string | undefined {
        return this.sharedOriginOrNone ?? this.session?.services?.path;
    }

    public close(): void {
        this.changeKeeping?.stop();
        this.changeKeeping = undefined;
        this.blueprints.dispose();
        this.code.dispose();
        this.sceneViews.dispose();
        this.uiView.dispose();
        this.session?.dispose();
        this.session = undefined;
        this.gameCode.forget();
        this.stackMapper = undefined;
        this.projectPanel?.dispose();
        this.projectPanel = undefined;
        this.dataAssets?.dispose();
        this.dataAssets = undefined;
        this.notices.follow(NO_WORKSPACE);
        this.notices.forgetLatest();
        this.workspaceHost.close();
        this.play.worldChanged("stopped");
        this.gameInput.worldChanged();
        this.console.log.clear();
        this.start?.close();
    }

    public dispose(): void {
        this.close();
        this.workspaceHost.dispose();
    }

    private log(level: EditorConsoleLevel, text: string): void {
        const workspace = this.workspace;
        if (workspace !== undefined && !workspace.closed) workspace.log(level, text);
        else this.console.log.add(level, text, Date.now());
    }
}
