import {networkConditionsOf} from "../../engine/network/networkConditions";
import type {NetworkConditions} from "../../engine/network/networkConditions";
import type {EditorMode, EditorNetworkStats, EditorRequest, EditorResultOf} from "../editorProtocol";
import type {EditorNoticeLevel, EditorPlaySession, EditorPlaySessions} from "./editorSession";
import {NO_PLAY_CLIENTS} from "../project/editorSettings";
import type {NetworkPlaySettings} from "../project/editorSettings";
import {FIRST_CLIENT} from "../project/dockPanelIds";
import {errorText} from "../../engine/debugging/errorText";

export interface NetworkPlayRequester {
    request<R extends EditorRequest>(request: R): Promise<EditorResultOf<R>>;
}

export interface NetworkPlayServer<Port> extends NetworkPlayRequester {
    acceptNetworkPort(port: Port): void;
}

export interface NetworkPlayClient extends NetworkPlayRequester {
    setNetworkConditions(conditions: NetworkConditions): void;
    dispose(): void;
}

export interface NetworkPlayChannel<Port> {
    readonly port1: Port;
    readonly port2: Port;
}

export interface NetworkPlaySlot {
    readonly client: number;
}

export interface NetworkPlayViews<Slot extends NetworkPlaySlot> {
    open(count: number): readonly Slot[];
    focus(client: number): void;
    close(): void;
}

export interface NetworkPlayClientStart<Port, Slot extends NetworkPlaySlot> {
    readonly slot: Slot;
    readonly label: string;
    readonly port: Port;
    readonly conditions: NetworkConditions;
    readonly ended: () => void;
}

export interface NetworkPlayOptions<Port, Slot extends NetworkPlaySlot> {
    readonly settings: () => Promise<NetworkPlaySettings>;
    readonly server: () => NetworkPlayServer<Port> | undefined;
    readonly channel: () => NetworkPlayChannel<Port>;
    readonly views: NetworkPlayViews<Slot>;
    readonly startClient: (start: NetworkPlayClientStart<Port, Slot>) => Promise<NetworkPlayClient>;
    readonly notice: (level: EditorNoticeLevel, text: string) => void;
}

interface RunningPlay {
    readonly clients: Map<number, NetworkPlayClient>;
    readonly sessions: readonly EditorPlaySession[];
    readonly started: Promise<void>;
}

export const SERVER_SESSION_LABEL = "Server";
export const NOT_NETWORKED_TEXT = "Played single-player: this project has no networking (nothing it reaches names NetworkServer, NetworkClient, Ghost or NetworkConnection), so it cannot host the clients set on the Network tab of Project Settings";

const CLIENT_LABEL_PREFIX = "Client ";
const EDIT_MODE: EditorMode = "edit";
const PAUSED_MODE: EditorMode = "paused";
const NO_SESSIONS: readonly EditorPlaySession[] = [];
const NO_STATS = null;

export function clientSessionLabel(client: number): string {
    return CLIENT_LABEL_PREFIX + client;
}

export class NetworkPlaySessions<Port, Slot extends NetworkPlaySlot> implements EditorPlaySessions {
    private mode: EditorMode = EDIT_MODE;
    private running: RunningPlay | undefined;
    private starting: Promise<void> | undefined;
    private conditions: NetworkConditions | undefined;
    private readonly listeners = new Set<() => void>();

    public constructor(private readonly options: NetworkPlayOptions<Port, Slot>) {
    }

    public get sessions(): readonly EditorPlaySession[] {
        return this.running?.sessions ?? NO_SESSIONS;
    }

    public get isRunning(): boolean {
        return this.running !== undefined;
    }

    public onChange(listener: () => void): () => void {
        this.listeners.add(listener);
        return () => {
            this.listeners.delete(listener);
        };
    }

    public async whenClientsStarted(): Promise<void> {
        await this.starting;
        await this.running?.started;
    }

    public async leavingPlay(): Promise<void> {
        this.stopped();
    }

    public async modeApplied(mode: EditorMode): Promise<void> {
        this.mode = mode;
        if (mode === EDIT_MODE) {
            this.stop();
            return;
        }
        if (this.running !== undefined) {
            await this.onEveryClient(client => client.request({op: "setMode", mode}));
            return;
        }
        await this.start();
    }

    public async stepped(): Promise<void> {
        if (this.running === undefined) {
            await this.modeApplied(PAUSED_MODE);
            return;
        }
        await this.onEveryClient(client => client.request({op: "step"}));
    }

    public stopped(): void {
        this.mode = EDIT_MODE;
        this.stop();
    }

    public suspend(): void {
        this.stop();
    }

    public async resume(): Promise<void> {
        if (this.mode !== EDIT_MODE && this.running === undefined) await this.start();
    }

    public setConditions(conditions: NetworkConditions): void {
        this.conditions = networkConditionsOf(conditions);
        for (const client of this.running?.clients.values() ?? []) client.setNetworkConditions(this.conditions);
    }

    private start(): Promise<void> {
        const starting = this.starting ??= this.startOnce().finally(() => {
            this.starting = undefined;
        });
        return starting;
    }

    private async startOnce(): Promise<void> {
        const settings = await this.options.settings();
        if (settings.clientCount === NO_PLAY_CLIENTS || this.mode === EDIT_MODE) return;
        const server = this.options.server();
        if (server === undefined) return;
        let listening: boolean;
        try {
            listening = (await server.request({op: "startNetworkServer"})).listening;
        } catch (error) {
            this.options.notice("error", `The multiplayer Play could not start its server: ${errorText(error)}`);
            return;
        }
        if (!listening) {
            this.options.notice("warn", NOT_NETWORKED_TEXT);
            return;
        }
        if (this.mode === EDIT_MODE || this.running !== undefined) return;
        const conditions = networkConditionsOf(settings);
        this.conditions = conditions;
        const slots = this.options.views.open(settings.clientCount);
        const clients = new Map<number, NetworkPlayClient>();
        const sessions: EditorPlaySession[] = [{label: SERVER_SESSION_LABEL, role: "server", networkStats: () => this.serverStats()}];
        const pending: Promise<void>[] = [];
        let resolveStarted: () => void = () => undefined;
        const running: RunningPlay = {clients, sessions, started: new Promise<void>(resolve => resolveStarted = resolve)};
        this.running = running;
        for (const slot of slots) {
            const label = clientSessionLabel(slot.client);
            sessions.push({label, role: "client", networkStats: () => this.clientStats(running, slot.client)});
            const channel = this.options.channel();
            server.acceptNetworkPort(channel.port1);
            pending.push(this.startClient(running, {slot, label, port: channel.port2, conditions, ended: () => this.clientEnded(running, slot.client)}));
        }
        this.options.views.focus(FIRST_CLIENT);
        this.changed();
        void Promise.all(pending).then(() => resolveStarted());
    }

    private async startClient(running: RunningPlay, start: NetworkPlayClientStart<Port, Slot>): Promise<void> {
        let client: NetworkPlayClient;
        try {
            client = await this.options.startClient(start);
        } catch (error) {
            if (this.running === running) this.options.notice("error", `${start.label} could not start: ${errorText(error)}`);
            return;
        }
        if (this.running !== running) {
            client.dispose();
            return;
        }
        running.clients.set(start.slot.client, client);
        if (this.conditions !== undefined) client.setNetworkConditions(this.conditions);
        this.changed();
        try {
            await client.request({op: "setMode", mode: this.mode});
        } catch (error) {
            if (this.running === running) this.options.notice("error", `${start.label} could not play: ${errorText(error)}`);
        }
    }

    private async serverStats(): Promise<EditorNetworkStats | null> {
        const server = this.options.server();
        if (server === undefined) return NO_STATS;
        return (await server.request({op: "getNetworkStats"})).stats;
    }

    private async clientStats(running: RunningPlay, client: number): Promise<EditorNetworkStats | null> {
        const session = running.clients.get(client);
        if (session === undefined) return NO_STATS;
        return (await session.request({op: "getNetworkStats"})).stats;
    }

    private clientEnded(running: RunningPlay, client: number): void {
        const session = running.clients.get(client);
        if (this.running !== running || session === undefined) return;
        running.clients.delete(client);
        session.dispose();
        this.options.notice("info", `${clientSessionLabel(client)} left the multiplayer Play`);
        this.changed();
    }

    private async onEveryClient(action: (client: NetworkPlayClient) => Promise<unknown>): Promise<void> {
        const running = this.running;
        if (running === undefined) return;
        await Promise.all([...running.clients].map(async ([client, session]) => {
            try {
                await action(session);
            } catch (error) {
                if (this.running === running) this.options.notice("error", `${clientSessionLabel(client)}: ${errorText(error)}`);
            }
        }));
    }

    private stop(): void {
        const running = this.running;
        if (running === undefined) return;
        this.running = undefined;
        for (const client of running.clients.values()) client.dispose();
        running.clients.clear();
        this.options.views.close();
        this.changed();
    }

    private changed(): void {
        for (const listener of [...this.listeners]) listener();
    }
}
