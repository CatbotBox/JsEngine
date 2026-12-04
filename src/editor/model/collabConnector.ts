import {streamedCollabChannel, webSocketCollabChannel, webSocketSessionUrl} from "../project/collabChannels";
import type {CollabChannelOpener, CollabWebSocketConstructor} from "../project/collabChannels";
import type {HttpFetch} from "../project/httpFetch";
import type {StreamingFetch} from "../project/serverEvents";
import {CollabSession} from "./collabSession";
import type {CollabPresenceSource} from "./collabSession";
import type {WorkspaceCollaborationFactory} from "./workspaceCollaboration";

export interface CollabConnection {
    readonly projectId: string;
    readonly fetch: HttpFetch & StreamingFetch;
    readonly serverOriginOrNone?: string;
    readonly authorizeUrl?: (url: string) => string;
    readonly webSocketOrNone?: CollabWebSocketConstructor;
    readonly nameOrNone?: string | null;
    readonly presenceOrNone?: CollabPresenceSource;
}

interface RuntimeEnvironment {
    readonly process?: {readonly env?: {readonly [name: string]: string | undefined}};
}

const USER_NAME_VARIABLES: readonly string[] = ["JSENGINE_EDITOR_NAME", "USERNAME", "USER"];

export function globalWebSocketOrNone(): CollabWebSocketConstructor | undefined {
    const candidate = (globalThis as {readonly WebSocket?: unknown}).WebSocket;
    return typeof candidate === "function" ? candidate as CollabWebSocketConstructor : undefined;
}

export function runtimeUserNameOrNone(): string | null {
    const env = (globalThis as RuntimeEnvironment).process?.env;
    for (const variable of USER_NAME_VARIABLES) {
        const name = env?.[variable]?.trim() ?? "";
        if (name.length > 0) return name;
    }
    return null;
}

export function collabChannelOpenerOf(connection: CollabConnection): CollabChannelOpener {
    const origin = connection.serverOriginOrNone;
    const url = origin === undefined ? undefined : webSocketSessionUrl(origin, connection.projectId);
    const webSocket = connection.webSocketOrNone;
    if (url !== undefined && webSocket !== undefined) return webSocketCollabChannel(connection.authorizeUrl?.(url) ?? url, webSocket);
    return streamedCollabChannel(connection.fetch, connection.projectId);
}

export function collaborationOf(connection: CollabConnection): WorkspaceCollaborationFactory {
    const open = collabChannelOpenerOf(connection);
    const name = connection.nameOrNone === undefined ? runtimeUserNameOrNone() : connection.nameOrNone;
    const presence = connection.presenceOrNone;
    return {attach: workspace => new CollabSession(workspace, presence === undefined ? {open, name} : {open, name, presence})};
}
