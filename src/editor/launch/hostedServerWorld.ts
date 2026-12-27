import {App, NetworkRoles} from "../../engine/core";
import {startServedWorld} from "../../engine/network/servedWorld";
import type {StartProject} from "../../engine/project/startGameTypes";
import {DataAssets} from "../../engine/scene/dataAssets";
import type {PageConnection} from "../../hosts/web/worldWorkerPlatform";
import type {ProjectFileSource} from "../project/projectFileSource";
import {EDITOR_MESSAGE_TYPE} from "../editorProtocol";
import type {EditorEventMessage} from "../editorProtocol";
import {ConsoleForwarder} from "../world/consoleForwarding";
import type {HostedPlayersTransport} from "./hostedPlayersTransport";
import {preloadProjectAssets} from "./projectAssetPreloading";
import {reportUncaughtErrors} from "./uncaughtErrors";
import type {UncaughtErrorScope} from "./uncaughtErrors";

export interface HostedServerScope extends UncaughtErrorScope {
    postMessage(message: EditorEventMessage): void;
}

const SKIPPED_UNKNOWN_TYPES = "skip";

export async function startHostedServerWorld(scope: HostedServerScope, page: PageConnection, files: ProjectFileSource, players: HostedPlayersTransport, port: number, startProject: StartProject): Promise<void> {
    new ConsoleForwarder(event => scope.postMessage({type: EDITOR_MESSAGE_TYPE, event})).attach();
    reportUncaughtErrors(scope, () => page.platform.now());
    const world = new App({platform: page.platform}).createWorld();
    world.onStopped.add(({error}) => {
        if (error !== undefined) page.fail(error);
    });
    await files.whenListed();
    await startServedWorld(world, port, served => startProject(served, {
        files,
        preload: paths => preloadProjectAssets(files, served.resources.get(DataAssets).assets, paths),
        networkRoles: NetworkRoles.Server,
        unknownComponentTypes: SKIPPED_UNKNOWN_TYPES,
    }), async ({maxMessageBytes}) => {
        await players.openPort(maxMessageBytes);
        return players;
    });
    page.reportReady();
}
