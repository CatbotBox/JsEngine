import {registerBuiltinImageDecoders} from "../../engine/assets/image/builtinDecoders";
import {App, NetworkRoles} from "../../engine/core";
import type {DebugWorld, RequestedQuitHandling, System, SystemCtor} from "../../engine/core";
import {NetworkClient} from "../../engine/network/networkClient";
import {NetworkSchemas} from "../../engine/network/networkSchemas";
import {activeRenderBackend} from "../../engine/rendering/renderBackend";
import {DataAssets} from "../../engine/scene/dataAssets";
import type {SchemaEntry} from "../../engine/scene/schemaEntries";
import {Input} from "../../engine/input";
import type {GpuCanvasPresenterFactory} from "../../backends/gpu/gpuCanvasPixelPresenter";
import {insertHostGlyphSource} from "../../hosts/web/canvasGlyphSource";
import {MESSAGE_PORT_SERVER_URL} from "../../hosts/web/messagePortClientTransport";
import {PageConnection} from "../../hosts/web/worldWorkerPlatform";
import type {WorldWorkerScope} from "../../hosts/web/worldWorkerPlatform";
import {GameViewBitmaps} from "./gameViewBitmaps";
import type {GameViewScope} from "./gameViewBitmaps";
import {HostedPlayersTransport} from "./hostedPlayersTransport";
import type {HostedPlayersScope} from "./hostedPlayersTransport";
import {startHostedServerWorld} from "./hostedServerWorld";
import {NetworkSessionChannel} from "./networkSessionChannel";
import type {NetworkSessionScope} from "./networkSessionChannel";
import {SceneViewChannel} from "./sceneViewChannel";
import type {SceneViewScope} from "./sceneViewChannel";
import {EditorNetworkServer} from "../world/editorNetworkServer";
import {EDITOR_SCHEMAS} from "../world/editorSchemas";
import {attachEditorWorldService} from "../world/editorWorldService";
import type {EditorServiceScope, EditorWorldService} from "../world/editorWorldService";
import {answerPulses} from "../model/worldPulseMessages";
import {ProjectFileSource} from "../project/projectFileSource";
import {createProjectSchemaRegistry} from "../../engine/project/projectSchemas";
import {NO_SPLASH} from "../../engine/project/projectSplash";
import type {StartProject} from "../../engine/project/startGameTypes";
import type {ProjectFilesChannel} from "../project/projectFileSource";
import {preloadProjectAssets, SetupStatusAssetFiles} from "./projectAssetPreloading";
import {markRunningSystem} from "./runningSystemMark";
import {reportUncaughtErrors} from "./uncaughtErrors";
import type {UncaughtErrorScope} from "./uncaughtErrors";

type ProjectEditorWorkerScope = WorldWorkerScope & EditorServiceScope & ProjectFilesChannel & SceneViewScope & NetworkSessionScope & GameViewScope & UncaughtErrorScope & HostedPlayersScope;
type SystemList = readonly SystemCtor<System>[];

export interface ProjectLists {
    readonly shared: SystemList;
    readonly backend: SystemList;
    readonly project: SystemList;
    readonly schemas: readonly SchemaEntry[];
}

export interface EditorBackend {
    readonly canvasPresenter?: GpuCanvasPresenterFactory;
}

export type EditorBackendInstaller = (world: DebugWorld, page: PageConnection, gameView: GameViewBitmaps) => Promise<EditorBackend | void>;

const SKIPPED_UNKNOWN_TYPES = "skip";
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
    projectLists: ProjectLists,
    installBackend: EditorBackendInstaller,
): Promise<void> {
    registerBuiltinImageDecoders();
    let editorService: EditorWorldService | undefined;
    const app = new App({platform: page.platform, handleRequestedQuit: () => editorService?.handleRequestedQuit() ?? QUIT_WITHOUT_EDITOR});
    const world = app.createDebugWorld();
    markRunningSystem(world, scope);
    const installed = await installBackend(world, page, gameView);
    const joining = network.client;
    world.resources.insert(new NetworkSchemas(createProjectSchemaRegistry({schemas: projectLists.schemas})));
    const networkClient = joining === undefined ? undefined : world.resources.insert(new NetworkClient(joining, () => world.platform.now()));
    const backendSystems = projectLists.backend;
    await files.whenListed();
    page.connectInput(world.resources.getOrCreate(Input));
    insertHostGlyphSource(world);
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
        gameplaySystems: [...backendSystems, ...projectLists.shared],
        systemsRecreatedOnStop: projectLists.project,
        refetchFiles: paths => files.refetch(paths),
        onFirstFrame: () => page.reportReady(),
        ...(networkClient === undefined ? {networkServer: new EditorNetworkServer(world, network.server)} : {}),
    });
    editorService = service;
    reportUncaughtErrors(scope, () => world.platform.now());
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

export function runProjectEditorWorker(startProject: StartProject, projectLists: ProjectLists, installBackend: EditorBackendInstaller): void {
    const scope = globalThis as unknown as ProjectEditorWorkerScope;
    const files = new ProjectFileSource(scope);
    const sceneView = new SceneViewChannel(scope);
    const network = new NetworkSessionChannel(scope);
    const players = new HostedPlayersTransport(scope);
    const gameView = new GameViewBitmaps(scope);
    answerPulses(scope);
    void PageConnection.open(scope, files).then(async page => {
        const servedPort = players.servedPortOrNone;
        try {
            if (servedPort !== undefined) await startHostedServerWorld(scope, page, files, players, servedPort, startProject);
            else await startProjectWorld(scope, page, files, sceneView, network, gameView, startProject, projectLists, installBackend);
        } catch (error) {
            console.error(error);
            page.fail(error);
        }
    });
}
