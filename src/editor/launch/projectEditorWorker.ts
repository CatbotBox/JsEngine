import {registerBuiltinImageDecoders} from "../../engine/assets/image/builtinDecoders";
import {App, NetworkRoles} from "../../engine/core";
import type {DebugWorld, RequestedQuitHandling, System, SystemCtor} from "../../engine/core";
import {NetworkClient} from "../../engine/network/networkClient";
import {activeRenderBackend} from "../../engine/rendering/renderBackend";
import {DataAssets} from "../../engine/scene/dataAssets";
import {Input} from "../../engine/input";
import type {GpuCanvasPresenterFactory} from "../../backends/gpu/gpuCanvasPixelPresenter";
import {TerminalInput} from "../../hosts/terminalInput/terminalInput";
import type {KeyReporting} from "../../hosts/terminalInput/terminalInput";
import {insertHostGlyphSource} from "../../hosts/web/canvasGlyphSource";
import {MESSAGE_PORT_SERVER_URL} from "../../hosts/web/messagePortClientTransport";
import {PageConnection} from "../../hosts/web/worldWorkerPlatform";
import type {WorldWorkerScope} from "../../hosts/web/worldWorkerPlatform";
import {GameViewBitmaps} from "./gameViewBitmaps";
import type {GameViewScope} from "./gameViewBitmaps";
import {TerminalInputChannel} from "./terminalInputChannel";
import {NetworkSessionChannel} from "./networkSessionChannel";
import type {NetworkSessionScope} from "./networkSessionChannel";
import {SceneViewChannel} from "./sceneViewChannel";
import type {SceneViewScope} from "./sceneViewChannel";
import {EditorNetworkServer} from "../world/editorNetworkServer";
import {EDITOR_SCHEMAS} from "../world/editorSchemas";
import {attachEditorWorldService} from "../world/editorWorldService";
import type {EditorServiceScope, EditorWorldService} from "../world/editorWorldService";
import {ProjectFileSource} from "../project/projectFileSource";
import {NO_SPLASH} from "../../engine/project/projectSplash";
import type {StartProject} from "../../engine/project/startGameTypes";
import type {ProjectFilesChannel} from "../project/projectFileSource";
import {preloadProjectAssets, SetupStatusAssetFiles} from "./projectAssetPreloading";

type ProjectEditorWorkerScope = WorldWorkerScope & EditorServiceScope & ProjectFilesChannel & SceneViewScope & NetworkSessionScope & GameViewScope;
type SystemList = readonly SystemCtor<System>[];

export interface ProjectSystemLists {
    readonly shared: SystemList;
    readonly backend: SystemList;
    readonly project: SystemList;
}

export interface EditorBackend {
    readonly canvasPresenter?: GpuCanvasPresenterFactory;
}

export type EditorBackendInstaller = (world: DebugWorld, page: PageConnection, gameView: GameViewBitmaps) => Promise<EditorBackend | void>;

const SKIPPED_UNKNOWN_TYPES = "skip";
const TERMINAL_MOUSE_REPORTING = true;
const TERMINAL_KEY_REPORTING: KeyReporting = "legacy";
const REPORTED_SCHEMA_CHANGES = "report";
const QUIT_WITHOUT_EDITOR: RequestedQuitHandling = "proceed";

async function startProjectWorld(
    scope: ProjectEditorWorkerScope,
    page: PageConnection,
    files: ProjectFileSource,
    sceneView: SceneViewChannel,
    network: NetworkSessionChannel,
    gameView: GameViewBitmaps,
    startProject: StartProject,
    systemLists: ProjectSystemLists,
    installBackend: EditorBackendInstaller,
): Promise<void> {
    registerBuiltinImageDecoders();
    let editorService: EditorWorldService | undefined;
    const app = new App({platform: gameView.platformOf(page.platform), handleRequestedQuit: () => editorService?.handleRequestedQuit() ?? QUIT_WITHOUT_EDITOR});
    const world = app.createDebugWorld();
    const installed = await installBackend(world, page, gameView);
    const joining = network.client;
    const networkClient = joining === undefined ? undefined : world.resources.insert(new NetworkClient(joining, () => world.platform.now()));
    const backendSystems = systemLists.backend;
    await files.whenListed();
    const input = world.resources.getOrCreate(Input);
    page.connectInput(input);
    insertHostGlyphSource(world);
    new TerminalInput({
        terminal: new TerminalInputChannel(scope),
        platform: page.platform,
        sink: input,
        mouse: TERMINAL_MOUSE_REPORTING,
        keyReporting: TERMINAL_KEY_REPORTING,
    }).start();
    const assetFiles = new SetupStatusAssetFiles(files, page);
    const preloadAssets = (paths: readonly string[]) => preloadProjectAssets(files, world.resources.get(DataAssets).assets, paths);
    const game = await startProject(world, {
        files: assetFiles,
        preload: preloadAssets,
        backendSystems,
        hostSchemas: EDITOR_SCHEMAS,
        unknownComponentTypes: SKIPPED_UNKNOWN_TYPES,
        schemaChanges: REPORTED_SCHEMA_CHANGES,
        splash: NO_SPLASH,
        ...(networkClient === undefined ? {} : {networkRoles: NetworkRoles.Client}),
    });
    assetFiles.stopReporting();
    networkClient?.connect(MESSAGE_PORT_SERVER_URL);
    const service = attachEditorWorldService(scope, world, game.registry, {
        preloadAssets,
        scenes: game.scenes,
        gameplaySystems: [...backendSystems, ...systemLists.shared],
        systemsRecreatedOnStop: systemLists.project,
        refetchFiles: paths => files.refetch(paths),
        onFirstFrame: () => page.reportReady(),
        ...(networkClient === undefined ? {networkServer: new EditorNetworkServer(world, network.server)} : {}),
    });
    editorService = service;
    const backend = activeRenderBackend(world);
    if (backend === undefined) return;
    sceneView.attach({
        backend,
        ...(installed?.canvasPresenter === undefined ? {} : {canvasPresenter: installed.canvasPresenter}),
        open: (view, presenter) => service.showFramedView(view, presenter),
        close: view => service.closeFramedView(view),
        frameInfo: view => service.framedViewInfo(view),
    });
}

export function runProjectEditorWorker(startProject: StartProject, systemLists: ProjectSystemLists, installBackend: EditorBackendInstaller): void {
    const scope = globalThis as unknown as ProjectEditorWorkerScope;
    const files = new ProjectFileSource(scope);
    const sceneView = new SceneViewChannel(scope);
    const network = new NetworkSessionChannel(scope);
    const gameView = new GameViewBitmaps(scope);
    void PageConnection.open(scope, files).then(async page => {
        try {
            await startProjectWorld(scope, page, files, sceneView, network, gameView, startProject, systemLists, installBackend);
        } catch (error) {
            console.error(error);
            page.fail(error);
        }
    });
}
