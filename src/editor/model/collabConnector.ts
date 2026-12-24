import {WebSocketClientTransport} from "../../engine/network/webSocketClientTransport";
import type {NetworkClientTransport, WebSocketConstructor} from "../../engine/network";
import {projectSessionRoute, webSocketSessionUrl} from "../project/sessionRoutes";
import {StreamedSessionTransport} from "../project/streamedSessionTransport";
import type {SessionFetch} from "../project/streamedSessionTransport";
import {CollabSession} from "./collabSession";
import type {CollabPresenceSource} from "./collabSession";
import type {WorkspaceCollaborationFactory} from "./workspaceCollaboration";

export interface CollabConnection {
    readonly projectId: string;
    readonly fetch: SessionFetch;
    readonly serverOriginOrNone?: string;
    readonly authorizeUrl?: (url: string) => string;
    readonly webSocketOrNone?: WebSocketConstructor;
    readonly nameOrNone?: string | null;
    readonly presenceOrNone?: CollabPresenceSource;
}

export interface SessionRoute {
    readonly transport: NetworkClientTransport;
    readonly url: () => string;
}

interface RuntimeEnvironment {
    readonly process?: {readonly env?: {readonly [name: string]: string | undefined}};
}

const USER_NAME_VARIABLES: readonly string[] = ["JSENGINE_EDITOR_NAME", "USERNAME", "USER"];

export function globalWebSocketOrNone(): WebSocketConstructor | undefined {
    const candidate = (globalThis as {readonly WebSocket?: unknown}).WebSocket;
    return typeof candidate === "function" ? candidate as WebSocketConstructor : undefined;
}

export function runtimeUserNameOrNone(): string | null {
    const env = (globalThis as RuntimeEnvironment).process?.env;
    for (const variable of USER_NAME_VARIABLES) {
        const name = env?.[variable]?.trim() ?? "";
        if (name.length > 0) return name;
    }
    return null;
}

export function sessionRouteOf(connection: CollabConnection): SessionRoute {
    const origin = connection.serverOriginOrNone;
    const url = origin === undefined ? undefined : webSocketSessionUrl(origin, connection.projectId);
    const webSocket = connection.webSocketOrNone;
    if (url !== undefined && webSocket !== undefined) {
        return {transport: new WebSocketClientTransport(webSocket), url: () => connection.authorizeUrl?.(url) ?? url};
    }
    const route = projectSessionRoute(connection.projectId);
    return {transport: new StreamedSessionTransport(connection.fetch), url: () => route};
}

export function collaborationOf(connection: CollabConnection): WorkspaceCollaborationFactory {
    const {transport, url} = sessionRouteOf(connection);
    const name = connection.nameOrNone === undefined ? runtimeUserNameOrNone() : connection.nameOrNone;
    const presence = connection.presenceOrNone;
    return {attach: workspace => new CollabSession(workspace, {transport, url, name, ...(presence === undefined ? {} : {presence})})};
}
