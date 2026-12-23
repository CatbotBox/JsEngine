import type {ProjectServer} from "../../editor/desktop";
import {MAX_COLLAB_MESSAGE_BYTES} from "../../editor/project/collabProtocol";
import {BunWebSocketUpgrades} from "../../hosts/server";

export interface ProjectSessionServing {
    readonly websocket: BunWebSocketUpgrades["handlers"];
    fetch(request: Request, server: Bun.Server): Promise<Response | undefined>;
}

const UPGRADE_HEADER = "upgrade";
const WEBSOCKET_UPGRADE = "websocket";

function isWebSocketUpgrade(request: Request): boolean {
    return request.headers.get(UPGRADE_HEADER)?.toLowerCase() === WEBSOCKET_UPGRADE;
}

export function servingProjectSessions(projectServer: ProjectServer | undefined, respond: (request: Request) => Promise<Response>): ProjectSessionServing {
    const upgrades = new BunWebSocketUpgrades({maxMessageBytes: MAX_COLLAB_MESSAGE_BYTES});
    return {
        websocket: upgrades.handlers,
        fetch: async (request, server) => {
            if (projectServer === undefined || !isWebSocketUpgrade(request) || !projectServer.isSessionPath(new URL(request.url))) return await respond(request);
            const accept = projectServer.sessionJoin(request);
            return accept instanceof Response ? accept : upgrades.accept(request, server, accept);
        },
    };
}
