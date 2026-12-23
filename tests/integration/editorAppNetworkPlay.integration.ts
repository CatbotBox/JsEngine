import {join, resolve} from "path";
import type {ProjectServer} from "../../src/editor/desktop";
import type {EditorNetworkStats} from "../../src/editor/editorProtocol";
import type {NetworkPlaySettings} from "../../src/editor/project/editorSettings";
import {stackOfPanel, UiWorldView} from "../../src/engine/ui";
import {MemoryPlatform} from "../../src/engine/testing";
import {ClientGameViewsTestWorld} from "../../src/editor/app/scripts/clientGameViewsTestHarness";
import {EditorAppPanel} from "../../src/editor/app/scripts/components";
import type {EditorAppProject} from "../../src/editor/app/scripts/editorAppProject";
import {networkSessionLine} from "../../src/editor/model/networkSessionLines";
import {ProjectWorldSession} from "../../src/editor/model/projectWorldSession";
import {GAME_VIEW_ID} from "../../src/editor/project/dockPanelIds";
import {BundleWorkers, copyProjectSources, createBuildingProjectServer, noCanvas, serverFetch, withServedProject} from "../support/editorProjectServer";
import {waitUntil} from "../support/waiting";
import {expect, finishTest, log} from "../support/integrationReport";

const ROOT = resolve(__dirname, "..", "..");
const DIST_FLAG = "--dist";
const SOURCE_PROJECT = join(ROOT, "demo", "swarm");
const FIXTURE_PREFIX = "editorAppNetworkPlay-";
const LOADED_LINE = /^info: Loaded (.+): (\d+) entities$/;
const LOAD_TIMEOUT_MS = 180_000;
const WORKSPACE_TIMEOUT_MS = 60_000;
const START_SCENE = "scenes/title.scene.json";
const JOIN_TIMEOUT_MS = 60_000;
const FRAME_TIMEOUT_MS = 30_000;
const STOP_TIMEOUT_MS = 10_000;
const PROJECT_WORLD_BACKEND = "cells";
const VIEW_COLUMNS = 80;
const VIEW_ROWS = 24;
const CLIENT_COUNT = 2;
const PLAY_SETTINGS: NetworkPlaySettings = {clientCount: CLIENT_COUNT, oneWayLatencyMs: 0, jitterMs: 0, lossFraction: 0, retransmitDelayMs: 0};
const SERVER_SESSION = 0;
const FIRST_CLIENT = 1;
const FIRST_CLIENT_PANEL = "client:1";
const ONE_CONNECTION = 1;

async function openedWorkspace(project: EditorAppProject): Promise<boolean> {
    const opened = await waitUntil(() => {
        const workspace = project.workspace;
        const start = workspace?.scenes.activeTab.scenes.find(entry => entry.path === START_SCENE && entry.loaded && entry.sceneId !== null);
        return workspace !== undefined && start !== undefined && workspace.entities.length > 0;
    }, WORKSPACE_TIMEOUT_MS);
    const workspace = project.workspace;
    if (!opened || workspace === undefined) return false;
    await new Promise<void>(resolve => workspace.whenIdle(resolve));
    return true;
}

function statsText(stats: EditorNetworkStats | null): string {
    return stats === null ? "no stats" : `${stats.connectionCount} connections, ${stats.ghostCount} ghosts`;
}

async function verifyNetworkPlay(server: ProjectServer, folder: string): Promise<void> {
    const lines: string[] = [];
    const workers = new BundleWorkers(server);
    const app = new ClientGameViewsTestWorld(new MemoryPlatform());
    const project = app.project;
    const session = new ProjectWorldSession({
        projectPath: folder,
        backend: PROJECT_WORLD_BACKEND,
        createCanvas: noCanvas,
        fetch: serverFetch(server),
        spawnWorker: url => workers.spawn(url),
        report: (level, text) => void lines.push(`${level}: ${text}`),
        onEvent: event => project.receive(event),
        onWorldChanged: (change, remap) => project.worldChanged(change, remap),
    });
    project.session = session;
    const step = (): void => app.world.step();
    try {
        await session.open();
        const loaded = await waitUntil(() => lines.some(line => LOADED_LINE.test(line)), LOAD_TIMEOUT_MS);
        expect(loaded, `the session builds Swarm and starts its editor worker (${JSON.stringify(lines)})`);
        if (!loaded) return;
        const settings = session.networkPlaySettings;
        expect(settings !== undefined, "the opened project keeps its network play settings on the project server");
        if (settings === undefined) return;
        const workspaceOpened = await openedWorkspace(project);
        expect(workspaceOpened, `the app's workspace opens the start scene ${START_SCENE}`);
        if (!workspaceOpened) return;
        await settings.save(PLAY_SETTINGS);
        await project.play.togglePlay();
        await session.whenClientsStarted();
        const views = session.clientViews.views;
        expect(project.play.mode === "play" && views.length === CLIENT_COUNT && workers.spawned.length === 1 + CLIENT_COUNT,
            `Play hosts in the edited world and starts ${CLIENT_COUNT} client workers (${project.play.stateText}, ${views.length} views, ${workers.spawned.length} workers)`);
        const sessions = session.playSessions.sessions;
        const joined = await waitUntil(async () => {
            const stats = await sessions[FIRST_CLIENT]?.networkStats();
            return stats !== null && stats !== undefined && stats.connectionCount === ONE_CONNECTION && stats.ghostCount > 0;
        }, JOIN_TIMEOUT_MS, {step});
        const clientStats = await sessions[FIRST_CLIENT]?.networkStats() ?? null;
        expect(joined, `Client 1 joined the server and receives its ghosts (${statsText(clientStats)})`);
        const everyClientJoined = await waitUntil(async () => (await sessions[SERVER_SESSION].networkStats())?.connectionCount === CLIENT_COUNT, JOIN_TIMEOUT_MS, {step});
        const serverStats = await sessions[SERVER_SESSION].networkStats();
        expect(everyClientJoined, `the server world counts every client (${statsText(serverStats)}); Network panel lines: ${JSON.stringify(sessions.map((shown, index) => networkSessionLine(shown, index === SERVER_SESSION ? serverStats : clientStats).text))}`);
        const panelShown = await waitUntil(() => app.panelOf(FIRST_CLIENT_PANEL) !== undefined && app.viewOf(FIRST_CLIENT) !== undefined, STOP_TIMEOUT_MS, {step});
        const view = app.viewOf(FIRST_CLIENT);
        const panelTitle = panelShown ? app.component(app.panelOf(FIRST_CLIENT_PANEL)!, EditorAppPanel).title : "";
        const besideGame = stackOfPanel(app.layout, FIRST_CLIENT_PANEL)?.id === stackOfPanel(app.layout, GAME_VIEW_ID)?.id;
        const showsClient = view !== undefined && app.component(view, UiWorldView).source === views[0].frames;
        expect(panelShown && panelTitle === "Game (Client 1)" && besideGame && showsClient,
            `the app docks a "${panelTitle}" tab beside Game (${besideGame}) showing Client 1's world (${showsClient})`);
        const frames = views[0].frames;
        frames.show(VIEW_COLUMNS, VIEW_ROWS);
        const drawn = await waitUntil(() => {
            frames.frameShown();
            return frames.frameNumber > 0;
        }, FRAME_TIMEOUT_MS, {step});
        expect(drawn, `Client 1's world draws frames for its Game panel (${frames.frameNumber})`);
        await project.play.togglePlay();
        const stopped = await waitUntil(() => session.clientViews.views.length === 0 && session.playSessions.sessions.length === 0 && app.panelOf(FIRST_CLIENT_PANEL) === undefined, STOP_TIMEOUT_MS, {step});
        expect(stopped && project.play.mode === "edit", `Stop ends the client worlds and removes their Game panels (${project.play.stateText})`);
        const errorLines = lines.filter(line => line.startsWith("error: "));
        expect(errorLines.length === 0 && workers.errors.length === 0, `no error lines or worker errors (${JSON.stringify([...errorLines, ...workers.errors])})`);
    } finally {
        app.dispose();
        session.dispose();
    }
}

async function main(): Promise<void> {
    if (typeof (globalThis as {Worker?: unknown}).Worker !== "function") {
        log("editor app network play check: skipped, this runtime has no Web Worker global");
        return;
    }
    if (process.argv.includes(DIST_FLAG)) {
        log("editor app network play check: skipped, a built site holds no project bundles");
        return;
    }
    if (process.versions.bun === undefined) {
        log("editor app network play check: skipped, building project workers needs bun");
        return;
    }
    await withServedProject({prefix: FIXTURE_PREFIX, label: "editor app network play", fill: folder => copyProjectSources(SOURCE_PROJECT, folder)}, createBuildingProjectServer(), verifyNetworkPlay);
    finishTest("editor app network play");
}

void main();
