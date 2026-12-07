import {errorFramesOf} from "../../engine/debugging/errorStack";
import {installDomInput} from "../../hosts/web/domInput";
import {keyOf} from "../../hosts/web/domKeys";
import {installGamepadInput} from "../../hosts/web/gamepadInput";
import {webGpuUsable} from "../../hosts/web/renderBackendBootstrap";
import {askForText} from "../page/dialogs";
import {createEditorShell} from "../page/editorShell";
import type {ProjectBuildServices} from "../page/editorShell";
import {DirectoryHandleProjectFileSystem} from "../project/directoryHandleProjectFileSystem";
import type {DirectoryHandleLike} from "../project/directoryHandles";
import {PROJECT_MANIFEST_FILE, validateProjectManifest} from "../../engine/project/projectManifest";
import type {ProjectManifest} from "../../engine/project/projectManifest";
import {targetRenderDefaults} from "../../engine/project/projectTargets";
import type {ProjectTargets} from "../../engine/project/projectTargets";
import {EDITOR_SETTINGS_FILE, gameTargetKey, parseEditorSettings, sameGameTarget} from "../project/editorSettings";
import type {EditorSettings, GameTarget} from "../project/editorSettings";
import type {CollabRole} from "../project/collabProtocol";
import {CachedNetworkPlaySettings, serverNetworkPlaySettings, storageNetworkPlaySettings} from "../project/networkPlaySettings";
import type {NetworkPlaySettingsStore} from "../project/networkPlaySettings";
import type {ProjectFileSystem} from "../project/projectFileSystem";
import {
    isBuildFailedEvent,
    isBuildSuccess,
    isRebuiltEvent,
    PROJECT_EVENT_BUILD_FAILED,
    PAIRING_CODE_PARAMETER,
    PROJECT_EVENT_REBUILT,
    PROJECT_QUERY_PARAMETER,
} from "../project/projectServerApi";
import {readPrebuiltProjectCode} from "../project/prebuiltProjectCode";
import type {BuildProjectResult, BuiltProject, GenerateProjectReport, OpenProjectResult} from "../project/projectServerApi";
import {ProjectServerAccess} from "../project/projectServerAccess";
import {SAMPLE_PROJECTS} from "../project/sampleProjects";
import {browserFetch, ProjectServerClient} from "../project/projectServerClient";
import type {ServerEventStream} from "../project/serverEvents";
import {EditorGamepads} from "./editorGamepads";
import {editorViewportFor, sceneViewportFor} from "./editorViewport";
import {uiViewportFor} from "./uiViewport";
import {EditorExtensionLoader} from "./editorExtensionLoader";
import {browseForFolder} from "./folderBrowser";
import {addressKeepingBackendOverride, chooseGameTarget, gpuFallbackNotice, webGpuAvailability, webGpuTargetProblem} from "./gameTargets";
import {registerGameTargetCommand} from "../model/gameTargetCommand";
import {gameTargetLabelText, projectGameTarget} from "../model/gameTargetNames";
import type {GameTargetChoice, WebGpuAvailability} from "./gameTargets";
import {ProjectRunner} from "./projectRunner";
import {browserStorageOrUndefined} from "./browserStorage";
import {pairedConnection} from "../model/projectServerPairing";
import {forgetRecentProject, readRecentProjects, rememberRecentProject} from "../model/recentProjects";
import {collaborationOf, globalWebSocketOrNone} from "../model/collabConnector";
import type {WorkspaceCollaborationFactory} from "../model/workspaceCollaboration";
import {StartScreen} from "./startScreen";
import type {StartScreenAction} from "./startScreen";

export type EditorPageState = "start" | "loading" | "ready" | "failed" | "stopped";

const EDITOR_STATE_KEY = "editorState";
const RENDER_BACKEND_KEY = "renderBackend";
const GAME_TARGET_KEY = "gameTarget";
const EDITOR_TITLE_SUFFIX = " - JsEngine editor";
const SCRIPT_TYPE = "text/javascript";
const ABORT_ERROR_NAME = "AbortError";
const PATH_SEPARATORS = /[\\/]+/;
const NO_SETTINGS: EditorSettings = {};
const SERVER_MODE_NOTE = "Pick any folder: a JsEngine project has a jsengine.project.json naming its entry module. Its code is built for the editor on open and rebuilt when it changes.";
const SERVER_WITHOUT_BUILD_NOTE = "This host cannot build project code";
const SHARED_MODE_NOTE = "This editor works on a project another machine shares through jsengine edit --share.";
const BROWSER_MODE_NOTE = "No dev server: projects open through the browser's folder access, and only projects whose code is already bundled can run.";
const NOT_BUNDLED = "Open it with the dev server (jsengine edit) or the desktop editor (jsengine edit --target window) to build it, or pick another target there.";
const CREATE_NEEDS_SERVER = "Creating a project needs the dev server (jsengine edit) or the desktop editor (jsengine edit --target window).";
const NO_FOLDER_ACCESS = "This browser cannot open folders (it has no File System Access API). Use a Chromium-based browser, the dev server (jsengine edit) or the desktop editor (jsengine edit --target window).";
const BUILD_WARNINGS_TITLE = "The game code built with warnings:";
const NO_TYPE_DIAGNOSTICS: readonly string[] = [];
const PROJECT_QUERY_NEEDS_SERVER ="?project= opens a folder on the dev server or in the desktop editor, and neither is answering here.";
const SWITCH_NEEDS_SERVER = "Switching the target rebuilds the game code, which needs the dev server (jsengine edit) or the desktop editor (jsengine edit --target window)";
const NEW_PROJECT_TITLE = "New project";
const PROJECT_NAME_LABEL = "Name of the new project";
const CREATE_PROJECT_TEXT = "Create";
const PROJECT_NAME_NEEDED = "Name the project";
const PAIRING_TEXT = "Pairing with the sharing editor…";
const SHARED_PROJECT_TEXT = "Opening the shared project…";
const SERVER_GONE = "The project server stopped answering; reload the page once the sharing editor runs again.";
const SHARED_BUILD_UNUSABLE = "this browser cannot run the sharing editor's last build; ask its owner to share with --share-builds so this editor builds its own";

type UrlAuthorization = (url: string) => string;

interface TargetSwitching {
    remember(gameTarget: GameTarget): Promise<void>;
    build(gameTarget: GameTarget): Promise<BuildProjectResult>;
}

interface ProjectLaunch {
    readonly manifest: ProjectManifest;
    readonly files: ProjectFileSystem;
    readonly workerUrl: string;
    readonly target: GameTargetChoice;
    readonly switching?: TargetSwitching;
    readonly buildWarnings?: readonly string[];
    readonly typeDiagnostics?: readonly string[];
    readonly events?: ServerEventStream;
    readonly editorExtensionsUrl?: string;
    readonly launchWarnings?: readonly string[];
    readonly generate?: () => Promise<GenerateProjectReport>;
    readonly projectBuild?: ProjectBuildServices;
    readonly networkPlay: NetworkPlaySettingsStore;
    readonly authorizeUrl: UrlAuthorization;
    readonly collaboration?: WorkspaceCollaborationFactory;
    readonly role?: CollabRole;
}

interface DirectoryPickerWindow {
    showDirectoryPicker?: (options?: {readonly mode?: "read" | "readwrite"}) => Promise<DirectoryHandleLike>;
}

function setPageState(state: EditorPageState): void {
    document.documentElement.dataset[EDITOR_STATE_KEY] = state;
}

function showGameTarget(gameTarget: GameTarget): void {
    document.documentElement.dataset[RENDER_BACKEND_KEY] = gameTarget.backend;
    document.documentElement.dataset[GAME_TARGET_KEY] = gameTargetKey(gameTarget);
}

async function pageWebGpuAvailability(): Promise<WebGpuAvailability> {
    return webGpuAvailability(await webGpuUsable(navigator, HTMLCanvasElement.prototype));
}

function describeError(error: unknown): string {
    return error instanceof Error ? error.message : String(error);
}

function unchangedUrl(url: string): string {
    return url;
}

function authorizedBuild<T extends BuiltProject>(built: T, authorizeUrl: UrlAuthorization): T {
    const extensions = built.editorExtensionsUrl === undefined ? {} : {editorExtensionsUrl: authorizeUrl(built.editorExtensionsUrl)};
    return {...built, workerUrl: authorizeUrl(built.workerUrl), ...extensions};
}

function scriptUrlOf(bytes: Uint8Array): string {
    return URL.createObjectURL(new Blob([bytes as Uint8Array<ArrayBuffer>], {type: SCRIPT_TYPE}));
}

function folderName(path: string): string {
    const parts = path.split(PATH_SEPARATORS).filter(part => part.length > 0);
    return parts[parts.length - 1] ?? path;
}

function modeNote(server: ProjectServerClient | undefined, pairingNeeded: boolean): string {
    if (pairingNeeded || server?.sharedProjectOnly === true) return SHARED_MODE_NOTE;
    if (server === undefined) return BROWSER_MODE_NOTE;
    const capabilities = server.capabilities;
    if (capabilities.build) return SERVER_MODE_NOTE;
    return `${SERVER_WITHOUT_BUILD_NOTE}: ${capabilities.buildUnavailableReason ?? "no reason given"}`;
}

class EditorStart {
    private readonly storage = browserStorageOrUndefined();
    private readonly screen: StartScreen;

    public constructor(private readonly server: ProjectServerClient | undefined, private readonly webGpu: WebGpuAvailability, private readonly access: ProjectServerAccess, pairingNeeded: boolean) {
        this.screen = new StartScreen(document.body, {
            openProject: () => void this.chooseFolder(),
            openRecent: project => void this.openServerProject(project.path),
            forgetRecent: project => this.screen.showRecent(forgetRecentProject(this.storage, project.path)),
            openSample: sample => void this.openServerProject(sample.path),
            samples: server?.capabilities.build === true ? SAMPLE_PROJECTS : [],
            modeNote: modeNote(server, pairingNeeded),
        });
        this.screen.showRecent(server === undefined ? [] : readRecentProjects(this.storage));
    }

    public async openFromQuery(path: string): Promise<void> {
        if (this.server === undefined) {
            this.fail("Cannot open the project", [PROJECT_QUERY_NEEDS_SERVER]);
            return;
        }
        await this.openServerProject(path);
    }

    public askForPairing(problem: string): void {
        setPageState("start");
        this.screen.askForPairingCode(problem, code => void this.pair(code));
    }

    public async openShared(server: ProjectServerClient): Promise<void> {
        setPageState("loading");
        this.screen.showBusy(SHARED_PROJECT_TEXT);
        let opened: OpenProjectResult;
        try {
            opened = await server.shared();
        } catch (error) {
            this.fail("Could not open the shared project", [describeError(error)], [{id: "retry", label: "Try again", run: () => void this.openShared(server)}]);
            return;
        }
        await this.buildAndLaunch(server, opened);
    }

    private async pair(code: string): Promise<void> {
        setPageState("loading");
        this.screen.showBusy(PAIRING_TEXT);
        const connection = await pairedConnection(this.access, code);
        if (connection.kind === "needsPairing") this.askForPairing(connection.problem);
        else if (connection.kind === "absent") this.fail("Cannot reach the project server", [SERVER_GONE], []);
        else await this.openShared(connection.client);
    }

    private backAction(): StartScreenAction {
        return {
            id: "back",
            label: "Back",
            run: () => {
                this.screen.clearMessage();
                setPageState("start");
            },
        };
    }

    private fail(title: string, problems: readonly string[], actions: readonly StartScreenAction[] = [this.backAction()]): void {
        setPageState("failed");
        this.screen.showProblems(title, problems, actions);
    }

    private chooseTarget(settings: EditorSettings, manifest: ProjectManifest): GameTargetChoice {
        return chooseGameTarget(settings.gameTarget, location.search, this.webGpu, projectGameTarget(manifest.targets));
    }

    private async chooseFolder(): Promise<void> {
        const server = this.server;
        try {
            if (server?.capabilities.pickFolder === true) {
                const path = await server.pickFolder();
                if (path !== null) await this.openServerProject(path);
            } else if (server?.capabilities.browse === true) {
                const path = await browseForFolder(document.body, requested => server.browse(requested));
                if (path !== null) await this.openServerProject(path);
            } else {
                await this.openWithDirectoryPicker();
            }
        } catch (error) {
            this.fail("Could not open a folder", [describeError(error)]);
        }
    }

    private async openServerProject(path: string): Promise<void> {
        const server = this.server;
        if (server === undefined) return;
        setPageState("loading");
        this.screen.showBusy(`Opening ${path}…`);
        let opened: OpenProjectResult;
        try {
            opened = await server.open(path);
        } catch (error) {
            this.fail(`Could not open ${path}`, [describeError(error)]);
            return;
        }
        await this.buildAndLaunch(server, opened);
    }

    private async createProject(server: ProjectServerClient, path: string): Promise<void> {
        const name = (await askForText(document, {
            title: NEW_PROJECT_TITLE,
            label: PROJECT_NAME_LABEL,
            initialValue: folderName(path),
            confirmText: CREATE_PROJECT_TEXT,
            validate: value => value.trim().length === 0 ? PROJECT_NAME_NEEDED : undefined,
        }))?.trim();
        if (name === undefined || name.length === 0) return;
        setPageState("loading");
        this.screen.showBusy(`Creating ${name} in ${path}…`);
        let created: OpenProjectResult;
        try {
            created = await server.create(path, name);
        } catch (error) {
            this.fail(`Could not create a project in ${path}`, [describeError(error)]);
            return;
        }
        await this.buildAndLaunch(server, created);
    }

    private retryAction(server: ProjectServerClient, opened: OpenProjectResult): StartScreenAction {
        return {id: "retry", label: "Try again", run: () => void (server.sharedProjectOnly ? this.openShared(server) : this.openServerProject(opened.path))};
    }

    private async buildAndLaunch(server: ProjectServerClient, opened: OpenProjectResult): Promise<void> {
        const validation = opened.validation;
        const shared = server.sharedProjectOnly;
        if (!validation.ok) {
            const create: StartScreenAction = {id: "createProject", label: "Create project here", run: () => void this.createProject(server, opened.path)};
            this.fail(`${opened.path} is not a JsEngine project`, validation.problems, shared ? [this.retryAction(server, opened)] : [create, this.backAction()]);
            return;
        }
        const manifest = validation.manifest;
        if (!shared) this.screen.showRecent(rememberRecentProject(this.storage, opened.path, manifest.name, Date.now()));
        this.screen.showBusy(`Building ${manifest.name}…`);
        const target = this.chooseTarget(await server.editorSettings(opened.id).catch(() => NO_SETTINGS), manifest);
        let built: BuildProjectResult;
        try {
            built = await server.buildOrLatest(opened.id, target.gameTarget);
        } catch (error) {
            this.fail(`Could not build ${manifest.name}`, [describeError(error)], [this.retryAction(server, opened), this.backAction()]);
            return;
        }
        if (!isBuildSuccess(built)) {
            this.fail(`Could not build ${manifest.name}`, built.errors, [this.retryAction(server, opened), this.backAction()]);
            return;
        }
        const unusable = webGpuTargetProblem(this.webGpu)(built.gameTarget);
        if (unusable !== undefined) {
            this.fail(`${manifest.name} cannot run here`, [unusable, SHARED_BUILD_UNUSABLE], [this.retryAction(server, opened)]);
            return;
        }
        const authorizeUrl = (url: string): string => this.access.authorizedUrl(url);
        built = authorizedBuild(built, authorizeUrl);
        const events = server.events(opened.id);
        const files = server.files(opened.id, folderName(opened.path), events);
        const switching: TargetSwitching = {
            remember: async gameTarget => {
                await server.updateEditorSettings(opened.id, {gameTarget});
            },
            build: gameTarget => server.build(opened.id, gameTarget),
        };
        const launched = {...target, gameTarget: built.gameTarget};
        const generate = () => server.generate(opened.id);
        const unavailableReason = server.capabilities.buildUnavailableReason;
        const projectBuild: ProjectBuildServices = {
            targetReport: buildTarget => server.targetReport(opened.id, buildTarget),
            packageProject: () => server.packageProject(opened.id),
            ...(unavailableReason === undefined ? {} : {unavailableReason}),
        };
        const networkPlay = new CachedNetworkPlaySettings(serverNetworkPlaySettings({
            editorSettings: () => server.editorSettings(opened.id),
            updateEditorSettings: settings => server.updateEditorSettings(opened.id, settings),
        }));
        const collaboration = collaborationOf({projectId: opened.id, fetch: this.access.fetch, serverOriginOrNone: location.origin, authorizeUrl, webSocketOrNone: globalWebSocketOrNone(), presenceOrNone: events});
        await this.launch({
            manifest, files, workerUrl: built.workerUrl, target: launched, switching, buildWarnings: built.warnings, typeDiagnostics: built.typeDiagnostics, events, editorExtensionsUrl: built.editorExtensionsUrl, generate, projectBuild, networkPlay, authorizeUrl, collaboration,
            role: server.role,
        });
    }

    private async openWithDirectoryPicker(): Promise<void> {
        const picker = (window as unknown as DirectoryPickerWindow).showDirectoryPicker;
        if (picker === undefined) {
            this.fail("Cannot open folders here", [NO_FOLDER_ACCESS]);
            return;
        }
        let handle: DirectoryHandleLike;
        try {
            handle = await picker({mode: "readwrite"});
        } catch (error) {
            if (error instanceof Error && error.name === ABORT_ERROR_NAME) return;
            throw error;
        }
        setPageState("loading");
        this.screen.showBusy(`Opening ${handle.name}…`);
        const files = new DirectoryHandleProjectFileSystem(handle);
        const manifestText = await files.readText(PROJECT_MANIFEST_FILE).catch(() => undefined);
        const filePaths = new Set((await files.list()).filter(entry => entry.kind === "file").map(entry => entry.path));
        const validation = validateProjectManifest(manifestText, path => filePaths.has(path));
        if (!validation.ok) {
            this.fail(`${handle.name} is not a JsEngine project`, [...validation.problems, CREATE_NEEDS_SERVER]);
            return;
        }
        const target = this.chooseTarget(parseEditorSettings(await files.readText(EDITOR_SETTINGS_FILE).catch(() => undefined)), validation.manifest);
        const code = await readPrebuiltProjectCode(files, validation.manifest, target.gameTarget);
        if (code.worker === undefined) {
            const missing = `The code of ${validation.manifest.name} is not bundled for ${gameTargetLabelText(target.gameTarget)} (no ${code.workerPath}).`;
            this.fail(`${validation.manifest.name} cannot run here`, [missing, NOT_BUNDLED]);
            return;
        }
        const editorExtensionsUrl = code.editorExtensions === undefined ? {} : {editorExtensionsUrl: scriptUrlOf(code.editorExtensions)};
        const networkPlay = new CachedNetworkPlaySettings(storageNetworkPlaySettings(this.storage, validation.manifest.name));
        await this.launch({manifest: validation.manifest, files, workerUrl: scriptUrlOf(code.worker), target, launchWarnings: code.warnings, networkPlay, authorizeUrl: unchangedUrl, ...editorExtensionsUrl});
    }

    private async launch(launch: ProjectLaunch): Promise<void> {
        this.screen.remove();
        const name = launch.manifest.name;
        document.title = name + EDITOR_TITLE_SUFFIX;
        const initialTarget = launch.target.gameTarget;
        const shell = createEditorShell(document.body, {
            targetLabel: gameTargetLabelText(initialTarget),
            closeProject: () => location.assign(addressKeepingBackendOverride(location.pathname, location.search)),
            keyOfEvent: keyOf,
            installGamepadInput,
            networkPlay: launch.networkPlay,
            ...(launch.generate === undefined ? {} : {generate: launch.generate}),
            ...(launch.projectBuild === undefined ? {} : {projectBuild: launch.projectBuild}),
        });
        let projectTargets: ProjectTargets | undefined = launch.manifest.targets;
        const pixelScaleOf = (gameTarget: GameTarget): number | undefined => targetRenderDefaults(projectTargets, gameTarget.target).pixelScale;
        launch.files.onChange(change => {
            if (!change.paths.includes(PROJECT_MANIFEST_FILE)) return;
            void launch.files.readText(PROJECT_MANIFEST_FILE).then(text => {
                const validation = validateProjectManifest(text);
                if (!validation.ok) return;
                projectTargets = validation.manifest.targets;
                document.title = validation.manifest.name + EDITOR_TITLE_SUFFIX;
            }, () => undefined);
        });
        const fallbackReason = launch.target.fallbackReason;
        if (fallbackReason !== undefined) {
            const notice = gpuFallbackNotice(initialTarget, fallbackReason);
            console.warn(notice);
            shell.notice("warn", notice);
        }
        showGameTarget(initialTarget);
        const gamepads = new EditorGamepads(() => shell.viewport.ownerDocument.defaultView ?? window);
        const runner = new ProjectRunner({
            shell,
            gameTarget: initialTarget,
            gameContainer: shell.viewport,
            viewportFor: (gameTarget, container, visible) => editorViewportFor(gameTarget, container, location.search, visible, pixelScaleOf(gameTarget)),
            sceneViewportFor: (gameTarget, container, visible) => sceneViewportFor(gameTarget, container, location.search, visible, pixelScaleOf(gameTarget)),
            uiViewportFor: (gameTarget, container, visible) => uiViewportFor(gameTarget, container, location.search, visible, pixelScaleOf(gameTarget)),
            onTargetChanged: gameTarget => {
                shell.showTargetLabel(gameTargetLabelText(gameTarget));
                showGameTarget(gameTarget);
            },
            files: launch.files,
            project: {name, startScene: launch.manifest.startScene ?? null},
            search: location.search,
            onReady: () => setPageState("ready"),
            onStopped: () => setPageState("stopped"),
            gamepads,
            networkPlay: launch.networkPlay,
            collaboration: launch.collaboration,
            role: launch.role,
        });
        installDomInput(shell.viewport, {sink: runner.input, cellArea: () => runner.cellArea()});
        gamepads.install(shell.viewport, {
            sink: runner.input,
            focused: shell.viewport.contains(shell.viewport.ownerDocument.activeElement),
        });
        shell.watchSceneViews(runner.sceneViews);
        shell.watchGameView(runner.gameView);
        shell.watchUiView(runner.uiView);
        window.addEventListener("pagehide", () => runner.exit());
        let desiredTarget = initialTarget;
        const switchTarget = async (gameTarget: GameTarget): Promise<void> => {
            const switching = launch.switching;
            if (switching === undefined) return;
            if (sameGameTarget(gameTarget, desiredTarget) && sameGameTarget(gameTarget, runner.gameTarget)) return;
            desiredTarget = gameTarget;
            const label = gameTargetLabelText(gameTarget);
            await switching.remember(gameTarget).catch(error => shell.notice("warn", `Could not remember the target in ${EDITOR_SETTINGS_FILE}: ${describeError(error)}`));
            shell.notice("info", `Building the game code for ${label}...`);
            let built: BuildProjectResult;
            try {
                built = await switching.build(gameTarget);
            } catch (error) {
                shell.notice("error", `Could not build the game code for ${label}: ${describeError(error)}`, errorFramesOf(error));
                return;
            }
            if (!isBuildSuccess(built)) {
                shell.notice("error", `The game code did not build for ${label}:\n${built.errors.join("\n")}`);
                return;
            }
            showBuildWarnings(built.warnings);
            if (sameGameTarget(built.gameTarget, desiredTarget)) runner.reload(authorizedBuild(built, launch.authorizeUrl));
        };
        const targets = registerGameTargetCommand(shell.commands, {
            current: () => runner.gameTarget,
            switchProblem: () => launch.switching === undefined ? SWITCH_NEEDS_SERVER : undefined,
            targetProblem: webGpuTargetProblem(this.webGpu),
            choose: gameTarget => void switchTarget(gameTarget),
        });
        shell.setGameTargetMenu(targets.menuEntries);
        let shownWarnings = "";
        const showBuildWarnings = (warnings: readonly string[]) => {
            const text = warnings.join("\n");
            if (text === shownWarnings) return;
            shownWarnings = text;
            if (warnings.length > 0) shell.notice("warn", `${BUILD_WARNINGS_TITLE}\n${text}`);
        };
        showBuildWarnings(launch.buildWarnings ?? []);
        shell.showTypeDiagnostics(launch.typeDiagnostics ?? NO_TYPE_DIAGNOSTICS);
        for (const warning of launch.launchWarnings ?? []) shell.notice("warn", warning);
        const extensions = new EditorExtensionLoader({reportError: text => shell.notice("error", text)});
        let extensionsUrl = launch.editorExtensionsUrl;
        let sessionStarted = false;
        launch.events?.on(PROJECT_EVENT_REBUILT, data => {
            if (!isRebuiltEvent(data) || !sameGameTarget(data.gameTarget, desiredTarget)) return;
            const rebuilt = authorizedBuild(data, launch.authorizeUrl);
            showBuildWarnings(rebuilt.warnings);
            runner.reload(rebuilt);
            shell.showTypeDiagnostics(rebuilt.typeDiagnostics ?? NO_TYPE_DIAGNOSTICS);
            extensionsUrl = rebuilt.editorExtensionsUrl;
            if (sessionStarted) void extensions.load(extensionsUrl);
        });
        launch.events?.on(PROJECT_EVENT_BUILD_FAILED, data => {
            if (isBuildFailedEvent(data)) shell.notice("error", `The game code did not build:\n${data.errors.join("\n")}`);
        });
        try {
            await runner.start(launch.workerUrl);
        } catch (error) {
            setPageState("failed");
            runner.showError(describeError(error));
            return;
        }
        sessionStarted = true;
        await extensions.load(extensionsUrl);
    }
}

export async function startEditorPage(): Promise<void> {
    const query = new URLSearchParams(location.search);
    const project = query.get(PROJECT_QUERY_PARAMETER)?.trim() ?? "";
    setPageState(project.length > 0 ? "loading" : "start");
    const access = new ProjectServerAccess(browserFetch(), location.origin, browserStorageOrUndefined());
    const [connection, webGpu] = await Promise.all([pairedConnection(access, query.get(PAIRING_CODE_PARAMETER) ?? undefined), pageWebGpuAvailability()]);
    const server = connection.kind === "connected" ? connection.client : undefined;
    const start = new EditorStart(server, webGpu, access, connection.kind === "needsPairing");
    if (connection.kind === "needsPairing") start.askForPairing(connection.problem);
    else if (server?.sharedProjectOnly === true) await start.openShared(server);
    else if (project.length > 0) await start.openFromQuery(project);
}
