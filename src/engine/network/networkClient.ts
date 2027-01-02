import {Resource} from "../core/resource";
import {NULL_ENTITY} from "../core/entity";
import type {Entity} from "../core/entity";
import type {EntityCommandBuffer} from "../core/entityCommandBuffer";
import type {InputMap} from "../input/inputMap";
import type {ComponentSchemaRegistry} from "../scene/componentSchemaRegistry";
import type {SceneLoader} from "../scene/sceneLoader";
import {InputCommandLayoutCache} from "./inputCommandLayout";
import type {InputCommandLayout} from "./inputCommandLayout";
import {NetworkCloseReason} from "./networkCloseReason";
import {NetworkConnection, NO_NETWORK_CONNECTION_ID} from "./networkConnection";
import {DEFAULT_NETWORK_LINK_SETTINGS, NetworkLink, NetworkLinkState} from "./networkLink";
import {NetworkMessageCodec} from "./networkMessageCodec";
import {NETWORK_PROTOCOL_VERSION, NetworkMessageKind} from "./networkMessages";
import type {NetworkMessage, NetworkRejectReason, SnapshotMessage} from "./networkMessages";
import {decodedOrClosed} from "./networkMessageReceiving";
import {positionQuantizeStepOf} from "./networkSettings";
import type {NetworkSettings} from "./networkSettings";
import type {NetworkStats} from "./networkStats";
import type {NetworkClientTransport} from "./networkTransport";
import {ReplicationLayoutCache} from "./replicationLayout";
import type {ReplicationLayout} from "./replicationLayout";
import {errorText} from "../debugging/errorText";

export const NetworkClientState = {
    Disconnected: "disconnected",
    Connecting: "connecting",
    Handshaking: "handshaking",
    Connected: "connected",
} as const;

export type NetworkClientState = typeof NetworkClientState[keyof typeof NetworkClientState];

export interface ClientGameMessageHandlers {
    joined(link: NetworkLink): void;
    received(payload: Uint8Array): void;
    disconnected(): void;
}

const NO_SCENE_PATH = "";
const NO_DETAIL = "";
const DISCONNECTED_BEFORE_CONNECTING_DETAIL = "disconnected before the connection was made";
const CLIENT_CONNECTION_ENTITY_NAME = "NetworkConnection";
const NO_REGISTRY = undefined;
const NO_INPUT_MAP = undefined;
const NO_BYTES = 0;
const CONNECTED_COUNT = 1;
const DISCONNECTED_COUNT = 0;

export class NetworkClient extends Resource {
    public gameMessages: ClientGameMessageHandlers | undefined;
    private _state: NetworkClientState = NetworkClientState.Disconnected;
    private _connectionId = NO_NETWORK_CONNECTION_ID;
    private _closeReason: NetworkCloseReason | undefined;
    private _rejectReason: NetworkRejectReason | undefined;
    private _closeDetail = NO_DETAIL;
    private requestedUrl: string | undefined;
    private _latestUrl: string | undefined;
    private disconnectRequested = false;
    private link: NetworkLink | undefined;
    private entity: Entity = NULL_ENTITY;
    private readonly codec = new NetworkMessageCodec();
    private readonly layouts = new ReplicationLayoutCache();
    private layout: ReplicationLayout = this.layouts.layoutFor(NO_REGISTRY);
    private readonly inputLayouts = new InputCommandLayoutCache();
    private inputLayout: InputCommandLayout = this.inputLayouts.layoutFor(NO_REGISTRY, NO_INPUT_MAP);
    private readonly snapshots: Uint8Array[] = [];
    private readonly snapshotMessages: SnapshotMessage[] = [];
    private readonly tilePieces: Uint8Array[] = [];
    private retiredSentBytes = NO_BYTES;
    private retiredReceivedBytes = NO_BYTES;

    public constructor(private readonly transport: NetworkClientTransport, private readonly nowMs: () => number) {
        super();
    }

    public get state(): NetworkClientState {
        return this._state;
    }

    public get connectionId(): number {
        return this._connectionId;
    }

    public get closeReason(): NetworkCloseReason | undefined {
        return this._closeReason;
    }

    public get rejectReason(): NetworkRejectReason | undefined {
        return this._rejectReason;
    }

    public get closeDetail(): string {
        return this._closeDetail;
    }

    public get latestUrlOrNone(): string | undefined {
        return this._latestUrl;
    }

    public get replicationLayout(): ReplicationLayout {
        return this.layout;
    }

    public get inputCommandLayout(): InputCommandLayout {
        return this.inputLayout;
    }

    public get receivedSnapshots(): readonly Uint8Array[] {
        return this.snapshots;
    }

    public get receivedSnapshotMessages(): readonly SnapshotMessage[] {
        return this.snapshotMessages;
    }

    public get receivedTilePieces(): readonly Uint8Array[] {
        return this.tilePieces;
    }

    public get roundTripMs(): number {
        return this.link?.roundTripMs ?? Number.NaN;
    }

    public get sentPayloadBytes(): number {
        return this.retiredSentBytes + (this.link?.sentPayloadBytes ?? NO_BYTES);
    }

    public get receivedPayloadBytes(): number {
        return this.retiredReceivedBytes + (this.link?.receivedPayloadBytes ?? NO_BYTES);
    }

    public updateStats(stats: NetworkStats): void {
        stats.roundTripMs = this.roundTripMs;
        stats.connectionCount = this._state === NetworkClientState.Connected ? CONNECTED_COUNT : DISCONNECTED_COUNT;
        stats.recordTraffic(this.nowMs(), this.sentPayloadBytes, this.receivedPayloadBytes);
    }

    public connect(url: string): void {
        if (this._state !== NetworkClientState.Disconnected) throw new Error(`NetworkClient.connect(${url}): the client is ${this._state}; disconnect first`);
        this._state = NetworkClientState.Connecting;
        this._closeReason = undefined;
        this._rejectReason = undefined;
        this._closeDetail = NO_DETAIL;
        this.requestedUrl = this._latestUrl = url;
        this.disconnectRequested = false;
    }

    public disconnect(): void {
        if (this._state === NetworkClientState.Disconnected) return;
        this.disconnectRequested = true;
    }

    public closeWithMalformedMessage(detail: string): void {
        this.link?.closeWith(NetworkCloseReason.MalformedMessage, detail);
    }

    public sendInputCommands(body: Uint8Array): boolean {
        const link = this.link;
        if (this._state !== NetworkClientState.Connected || link === undefined || link.state !== NetworkLinkState.Open) return false;
        link.send(this.codec.encode({kind: NetworkMessageKind.InputCommands, payload: body}));
        return true;
    }

    public update(
        commands: EntityCommandBuffer,
        settings: NetworkSettings | undefined,
        scenes: SceneLoader | undefined,
        registry: ComponentSchemaRegistry | undefined,
        inputMap: InputMap | undefined,
    ): void {
        this.snapshots.length = 0;
        this.snapshotMessages.length = 0;
        this.tilePieces.length = 0;
        this.layout = this.layouts.layoutFor(registry, positionQuantizeStepOf(settings));
        this.inputLayout = this.inputLayouts.layoutFor(registry, inputMap);
        if (this.disconnectRequested) {
            this.disconnectRequested = false;
            this.closeLocally(commands);
            return;
        }
        const url = this.requestedUrl;
        if (url !== undefined) {
            this.requestedUrl = undefined;
            this.link = new NetworkLink(this.nowMs, settings?.linkSettings() ?? DEFAULT_NETWORK_LINK_SETTINGS);
            this.link.connect(this.transport, url);
        }
        const link = this.link;
        if (link === undefined) return;
        link.update();
        if (this._state === NetworkClientState.Connecting && link.state === NetworkLinkState.Open) {
            link.send(this.codec.encode({
                kind: NetworkMessageKind.Hello,
                protocolVersion: NETWORK_PROTOCOL_VERSION,
                replicationHash: this.layout.hash,
                inputCommandHash: this.inputLayout.hash,
            }));
            this._state = NetworkClientState.Handshaking;
        }
        this.receive(link, commands, scenes);
        if (this.link === link && link.state === NetworkLinkState.Closed) this.finish(commands, link.closeReason!, link.closeDetail);
    }

    private closeLocally(commands: EntityCommandBuffer): void {
        this.requestedUrl = undefined;
        const link = this.link;
        if (link === undefined) {
            this.finish(commands, NetworkCloseReason.ClosedLocally, DISCONNECTED_BEFORE_CONNECTING_DETAIL);
            return;
        }
        link.close();
        this.finish(commands, link.closeReason!, link.closeDetail);
    }

    private receive(link: NetworkLink, commands: EntityCommandBuffer, scenes: SceneLoader | undefined): void {
        for (let payload = link.receive(); payload !== undefined; payload = link.receive()) {
            const message = decodedOrClosed(this.codec, link, payload, this.gameMessages);
            if (message === undefined || !this.handle(link, message, commands, scenes)) return;
        }
    }

    private handle(link: NetworkLink, message: NetworkMessage, commands: EntityCommandBuffer, scenes: SceneLoader | undefined): boolean {
        switch (message.kind) {
            case NetworkMessageKind.Welcome:
                if (this._state !== NetworkClientState.Handshaking) return this.closeMalformed(link, `received Welcome while ${this._state}`);
                this._state = NetworkClientState.Connected;
                this._connectionId = message.connectionId;
                this.entity = commands.createEntity(CLIENT_CONNECTION_ENTITY_NAME, [new NetworkConnection(message.connectionId)]);
                this.loadScene(scenes, message.scenePath);
                this.gameMessages?.joined(link);
                return true;
            case NetworkMessageKind.LoadScene:
                if (this._state !== NetworkClientState.Connected) return this.closeMalformed(link, `received LoadScene while ${this._state}`);
                this.loadScene(scenes, message.scenePath);
                return true;
            case NetworkMessageKind.Reject:
                link.close();
                this.finish(commands, link.closeReason!, message.detail);
                this._rejectReason = message.reason;
                return false;
            case NetworkMessageKind.Snapshot:
                if (this._state !== NetworkClientState.Connected) return this.closeMalformed(link, `received Snapshot while ${this._state}`);
                this.snapshots.push(message.payload);
                this.snapshotMessages.push(message);
                return true;
            case NetworkMessageKind.TilePieces:
                if (this._state !== NetworkClientState.Connected) return this.closeMalformed(link, `received TilePieces while ${this._state}`);
                this.tilePieces.push(message.payload);
                return true;
            case NetworkMessageKind.GameMessage:
                this.gameMessages!.received(message.payload);
                return true;
            case NetworkMessageKind.Hello:
                return this.closeMalformed(link, "received Hello, which only clients send");
            case NetworkMessageKind.InputCommands:
                return this.closeMalformed(link, "received InputCommands, which only clients send");
        }
    }

    private closeMalformed(link: NetworkLink, detail: string): boolean {
        link.closeWith(NetworkCloseReason.MalformedMessage, detail);
        return false;
    }

    private loadScene(scenes: SceneLoader | undefined, path: string): void {
        if (path === NO_SCENE_PATH) return;
        if (scenes === undefined) {
            console.error(`NetworkClient: the server asked for the scene ${path}, but this world has no SceneLoader`);
            return;
        }
        if (scenes.active()?.path === path) return;
        scenes.prepare(path).then(prepared => scenes.loadPrepared(prepared)).catch(error => console.error(`NetworkClient: could not load the scene ${path} the server asked for: ${errorText(error)}`));
    }

    private finish(commands: EntityCommandBuffer, reason: NetworkCloseReason, detail: string): void {
        if (this.entity !== NULL_ENTITY) commands.destroyEntity(this.entity);
        this.entity = NULL_ENTITY;
        const link = this.link;
        if (link !== undefined) {
            this.retiredSentBytes += link.sentPayloadBytes;
            this.retiredReceivedBytes += link.receivedPayloadBytes;
        }
        this.link = undefined;
        this.snapshots.length = 0;
        this.snapshotMessages.length = 0;
        this.tilePieces.length = 0;
        this._state = NetworkClientState.Disconnected;
        this._connectionId = NO_NETWORK_CONNECTION_ID;
        this._closeReason = reason;
        this._closeDetail = detail;
        this.gameMessages?.disconnected();
    }
}
