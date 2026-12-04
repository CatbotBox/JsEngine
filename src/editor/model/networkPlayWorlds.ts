import {networkConditionsOf} from "../../engine/network/networkConditions";
import type {NetworkConditions} from "../../engine/network/networkConditions";
import type {EditorEvent} from "../editorProtocol";
import {DEFAULT_NETWORK_PLAY_SETTINGS} from "../project/editorSettings";
import type {NetworkPlaySettingsStore} from "../project/networkPlaySettings";
import type {EditorEventSource, EditorNoticeLevel} from "./editorSession";
import {NetworkPlaySessions} from "./networkPlaySessions";
import type {NetworkPlayChannel, NetworkPlayClient, NetworkPlayClientStart, NetworkPlayRequester, NetworkPlayServer, NetworkPlaySlot, NetworkPlayViews} from "./networkPlaySessions";

export interface NetworkPlayWorld {
    readonly client: NetworkPlayRequester;
    readonly events: EditorEventSource;
}

export interface NetworkPlayServerWorld<Port> extends NetworkPlayWorld {
    acceptNetworkPort(port: Port): void;
}

export interface NetworkPlayClientWorld extends NetworkPlayWorld {
    setNetworkConditions(conditions: NetworkConditions): void;
    dispose(): void;
}

export type NetworkPlayNotice = (level: EditorNoticeLevel, text: string, stackOrNone?: string) => void;

export interface NetworkPlayWorlds<Port, Slot extends NetworkPlaySlot> {
    readonly settings: () => NetworkPlaySettingsStore | undefined;
    readonly server: () => NetworkPlayServerWorld<Port> | undefined;
    readonly channel: () => NetworkPlayChannel<Port>;
    readonly views: NetworkPlayViews<Slot>;
    readonly startClient: (start: NetworkPlayClientStart<Port, Slot>) => Promise<NetworkPlayClientWorld>;
    readonly notice: NetworkPlayNotice;
}

export function isPlayStopped(event: EditorEvent): boolean {
    return event.kind === "modeChanged" && event.mode === "edit";
}

export function networkPlayServerOf<Port>(world: NetworkPlayServerWorld<Port>): NetworkPlayServer<Port> {
    return {request: request => world.client.request(request), acceptNetworkPort: port => world.acceptNetworkPort(port)};
}

export function joinedNetworkPlayClient<Port, Slot extends NetworkPlaySlot>(start: NetworkPlayClientStart<Port, Slot>, world: NetworkPlayClientWorld, notice: NetworkPlayNotice): NetworkPlayClient {
    const stopWatching = world.events.onEvent(event => {
        if (isPlayStopped(event)) start.ended();
        else if (event.kind === "console" && event.level === "error") notice("error", `${start.label}: ${event.text}`, event.stack);
        else if (event.kind === "worldStopped") notice("error", `${start.label} stopped: ${event.error}`, event.stack);
    });
    return {
        request: request => world.client.request(request),
        setNetworkConditions: conditions => world.setNetworkConditions(conditions),
        dispose: () => {
            stopWatching();
            world.dispose();
        },
    };
}

export function followSavedNetworkConditions<Port, Slot extends NetworkPlaySlot>(store: NetworkPlaySettingsStore, sessions: NetworkPlaySessions<Port, Slot>): () => void {
    return store.onSaved(settings => sessions.setConditions(networkConditionsOf(settings)));
}

export function networkPlaySessionsOver<Port, Slot extends NetworkPlaySlot>(worlds: NetworkPlayWorlds<Port, Slot>): NetworkPlaySessions<Port, Slot> {
    return new NetworkPlaySessions<Port, Slot>({
        settings: () => worlds.settings()?.load() ?? Promise.resolve(DEFAULT_NETWORK_PLAY_SETTINGS),
        server: () => {
            const server = worlds.server();
            return server === undefined ? undefined : networkPlayServerOf(server);
        },
        channel: worlds.channel,
        views: worlds.views,
        startClient: async start => joinedNetworkPlayClient(start, await worlds.startClient(start), worlds.notice),
        notice: worlds.notice,
    });
}
