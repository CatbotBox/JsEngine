import type {ProjectServer} from "../../editor/desktop";
import {MAX_COLLAB_MESSAGE_BYTES} from "../../editor/project/collabProtocol";
import {BunWebSocketUpgrades} from "../../hosts/server";
import {MAX_PLAYER_MESSAGE_BYTES} from "../online/matches/matchPlayers";

export interface ProjectSessionServing {
    readonly websocket: BunWebSocketUpgrades["handlers"];
    readonly accept: BunWebSocketUpgrades["accept"];
    fetch(request: Request, server: Bun.Server): Promise<Response | undefined>;
}

const UPGRADE_HEADER = "upgrade";
const WEBSOCKET_UPGRADE = "websocket";

function isWebSocketUpgrade(request: Request): boolean {
    return request.headers.get(UPGRADE_HEADER)?.toLowerCase() === WEBSOCKET_UPGRADE;
}

export function servingProjectSessions(projectServer: ProjectServer | undefined, respond: (request: Request) => Promise<Response>): ProjectSessionServing {
    const upgrades = new BunWebSocketUpgrades({maxMessageBytes: projectServer === undefined ? MAX_PLAYER_MESSAGE_BYTES : MAX_COLLAB_MESSAGE_BYTES});
    return {
        websocket: upgrades.handlers,
        accept: (request, server, accept) => upgrades.accept(request, server, accept),
        fetch: async (request, server) => {
            if (projectServer === undefined || !isWebSocketUpgrade(request) || !projectServer.isSessionPath(new URL(request.url))) return await respond(request);
            const accept = projectServer.sessionJoin(request);
            return accept instanceof Response ? accept : upgrades.accept(request, server, accept);
        },
    };
}
