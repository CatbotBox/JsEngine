import {Resource} from "../core/resource";
import type {Entity} from "../core/entity";
import type {EntityCommandBuffer} from "../core/entityCommandBuffer";
import type {InputMap} from "../input/inputMap";
import {MS_PER_SECOND} from "../math/units";
import type {ComponentSchemaRegistry} from "../scene/componentSchemaRegistry";
import {ConnectionInputCommands} from "./connectionInputCommands";
import {InputCommandReader} from "./inputCommandCodec";
import {InputCommandLayoutCache} from "./inputCommandLayout";
import type {InputCommandLayout} from "./inputCommandLayout";
import {MalformedNetworkMessageError} from "./malformedNetworkMessageError";
import {NetworkCloseReason} from "./networkCloseReason";
import {NetworkConnection} from "./networkConnection";
import {DEFAULT_NETWORK_LINK_SETTINGS, NetworkLink, NetworkLinkState} from "./networkLink";
import type {NetworkLinkSettings} from "./networkLink";
import {NetworkMessageCodec} from "./networkMessageCodec";
import {NETWORK_PROTOCOL_VERSION, NetworkMessageKind, NetworkRejectReason} from "./networkMessages";
import type {HelloMessage} from "./networkMessages";
import {decodedOrClosed} from "./networkMessageReceiving";
import {positionQuantizeStepOf} from "./networkSettings";
import type {NetworkSettings} from "./networkSettings";
import type {NetworkStats} from "./networkStats";
import type {NetworkListener, NetworkServerTransport, NetworkTransportConnection, NetworkTransportHandlers} from "./networkTransport";
import {DEFAULT_CLIENT_RECEIVE_LIMITS} from "./receiveAllowance";
import type {ReceiveLimits} from "./receiveAllowance";
import {ReplicationLayoutCache} from "./replicationLayout";
import type {ReplicationLayout} from "./replicationLayout";

export interface NetworkServerConnection {
    readonly id: number;
    readonly link: NetworkLink;
    readonly entity: Entity;
    readonly inputs: ConnectionInputCommands;
}

export interface ServerGameMessageHandlers {
    joined(connection: NetworkServerConnection): void;
    received(connection: NetworkServerConnection, payload: Uint8Array): void;
    left(connection: NetworkServerConnection, reason: NetworkCloseReason): void;
}

const FIRST_CONNECTION_ID = 1;
const NO_SCENE_PATH = "";
const UNSET_CLOCK_MS = 0;
const HASH_RADIX = 16;
const HASH_DIGITS = 8;
const NO_REGISTRY = undefined;
const NO_INPUT_MAP = undefined;
const NO_BYTES = 0;
const NO_INPUTS = 0;
const NO_SECONDS = 0;

function unsetClock(): number {
    return UNSET_CLOCK_MS;
}

function connectionEntityName(id: number): string {
    return `NetworkConnection ${id}`;
}

export function replicationHashText(hash: number): string {
    return `0x${hash.toString(HASH_RADIX).padStart(HASH_DIGITS, "0")}`;
}

export class NetworkServer extends Resource {
    public gameMessages: ServerGameMessageHandlers | undefined;
    private listener: NetworkListener | undefined;
    private settings: NetworkLinkSettings = DEFAULT_NETWORK_LINK_SETTINGS;
    private clientLimits: ReceiveLimits = DEFAULT_CLIENT_RECEIVE_LIMITS;
    private nowMs: () => number = unsetClock;
    private readonly pending: NetworkLink[] = [];
    private readonly joined: NetworkServerConnection[] = [];
    private nextConnectionId = FIRST_CONNECTION_ID;
    private announcedScenePath = NO_SCENE_PATH;
    private restartAtMs: number | undefined;
    private readonly codec = new NetworkMessageCodec();
    private readonly layouts = new ReplicationLayoutCache();
    private layout: ReplicationLayout = this.layouts.layoutFor(NO_REGISTRY);
    private readonly inputLayouts = new InputCommandLayoutCache();
    private inputLayout: InputCommandLayout = this.inputLayouts.layoutFor(NO_REGISTRY, NO_INPUT_MAP);
    private readonly inputReader = new InputCommandReader();
    private readonly connectionsById = new Map<number, NetworkServerConnection>();
    private retiredSentBytes = NO_BYTES;
    private retiredReceivedBytes = NO_BYTES;
    private retiredLateInputCount = NO_INPUTS;
    private retiredEarlyInputCount = NO_INPUTS;

    public get replicationLayout(): ReplicationLayout {
        return this.layout;
    }

    public get inputCommandLayout(): InputCommandLayout {
        return this.inputLayout;
    }

    public get sentPayloadBytes(): number {
        let total = this.retiredSentBytes;
        for (let i = 0; i < this.pending.length; i++) total += this.pending[i].sentPayloadBytes;
        for (let i = 0; i < this.joined.length; i++) total += this.joined[i].link.sentPayloadBytes;
        return total;
    }

    public get receivedPayloadBytes(): number {
        let total = this.retiredReceivedBytes;
        for (let i = 0; i < this.pending.length; i++) total += this.pending[i].receivedPayloadBytes;
        for (let i = 0; i < this.joined.length; i++) total += this.joined[i].link.receivedPayloadBytes;
        return total;
    }

    public get meanRoundTripMs(): number {
        let total = 0, measured = 0;
        for (let i = 0; i < this.joined.length; i++) {
            const roundTripMs = this.joined[i].link.roundTripMs;
            if (!Number.isFinite(roundTripMs)) continue;
            total += roundTripMs;
            measured++;
        }
        return measured === 0 ? Number.NaN : total / measured;
    }

    public get connectionCount(): number {
        return this.joined.length;
    }

    public get pendingCount(): number {
        return this.pending.length;
    }

    public get connections(): readonly NetworkServerConnection[] {
        return this.joined;
    }

    public connectionWithId(id: number): NetworkServerConnection | undefined {
        return this.connectionsById.get(id);
    }

    public get lateInputCount(): number {
        let total = this.retiredLateInputCount;
        for (let i = 0; i < this.joined.length; i++) total += this.joined[i].inputs.lateInputCount;
        return total;
    }

    public get earlyInputCount(): number {
        let total = this.retiredEarlyInputCount;
        for (let i = 0; i < this.joined.length; i++) total += this.joined[i].inputs.earlyInputCount;
        return total;
    }

    public get meanInputMarginTicks(): number {
        let total = 0, measured = 0;
        for (let i = 0; i < this.joined.length; i++) {
            const marginTicks = this.joined[i].inputs.smoothedMarginTicks;
            if (Number.isNaN(marginTicks)) continue;
            total += marginTicks;
            measured++;
        }
        return measured === 0 ? Number.NaN : total / measured;
    }

    public get isListening(): boolean {
        return this.listener !== undefined;
    }

    public listen(transport: NetworkServerTransport, port: number, settings: NetworkLinkSettings, nowMs: () => number, clientLimits: ReceiveLimits = DEFAULT_CLIENT_RECEIVE_LIMITS): NetworkListener {
        if (this.listener !== undefined) throw new Error(`this NetworkServer already listens on port ${this.listener.port}; close it before listening again`);
        this.settings = settings;
        this.nowMs = nowMs;
        this.clientLimits = clientLimits;
        const listener = transport.listen(port, connection => this.accept(connection));
        this.listener = listener;
        return listener;
    }

    public announceRestart(inSeconds: number): void {
        this.restartAtMs = this.nowMs() + inSeconds * MS_PER_SECOND;
        for (const {link} of this.joined) this.sendRestartNotice(link);
    }

    public close(): void {
        for (const link of this.pending) link.close();
        for (const connection of this.joined) connection.link.close();
        const listener = this.listener;
        this.listener = undefined;
        listener?.close();
    }

    public update(
        commands: EntityCommandBuffer,
        activeScenePath: string,
        registry: ComponentSchemaRegistry | undefined,
        settings: NetworkSettings | undefined,
        inputMap: InputMap | undefined,
        tick: number,
    ): void {
        this.layout = this.layouts.layoutFor(registry, positionQuantizeStepOf(settings));
        this.inputLayout = this.inputLayouts.layoutFor(registry, inputMap);
        this.announceScene(activeScenePath);
        this.updatePending(commands, activeScenePath);
        this.updateJoined(commands, tick);
    }

    public updateStats(stats: NetworkStats): void {
        stats.roundTripMs = this.meanRoundTripMs;
        stats.connectionCount = this.joined.length;
        stats.recordTraffic(this.nowMs(), this.sentPayloadBytes, this.receivedPayloadBytes);
        stats.inputMarginTicks = this.meanInputMarginTicks;
        stats.lateInputCount = this.lateInputCount;
        stats.earlyInputCount = this.earlyInputCount;
    }

    private accept(connection: NetworkTransportConnection): NetworkTransportHandlers {
        const link = new NetworkLink(this.nowMs, this.settings, this.clientLimits);
        link.accept(connection);
        this.pending.push(link);
        return link;
    }

    private announceScene(activeScenePath: string): void {
        if (activeScenePath === this.announcedScenePath) return;
        this.announcedScenePath = activeScenePath;
        if (activeScenePath === NO_SCENE_PATH) return;
        const message = this.codec.encode({kind: NetworkMessageKind.LoadScene, scenePath: activeScenePath});
        for (const connection of this.joined) {
            if (connection.link.state === NetworkLinkState.Open) connection.link.send(message);
        }
    }

    private updatePending(commands: EntityCommandBuffer, activeScenePath: string): void {
        const pending = this.pending;
        let kept = 0;
        for (let i = 0; i < pending.length; i++) {
            const link = pending[i];
            link.update();
            if (this.handshake(link, commands, activeScenePath)) continue;
            if (link.state === NetworkLinkState.Closed) this.retire(link);
            else pending[kept++] = link;
        }
        pending.length = kept;
    }

    private retire(link: NetworkLink): void {
        this.retiredSentBytes += link.sentPayloadBytes;
        this.retiredReceivedBytes += link.receivedPayloadBytes;
    }

    private handshake(link: NetworkLink, commands: EntityCommandBuffer, activeScenePath: string): boolean {
        for (let payload = link.receive(); payload !== undefined && link.state === NetworkLinkState.Open; payload = link.receive()) {
            const message = decodedOrClosed(this.codec, link, payload);
            if (message === undefined) return false;
            if (message.kind !== NetworkMessageKind.Hello) {
                link.closeWith(NetworkCloseReason.MalformedMessage, `received a message of kind ${message.kind} before Hello`);
                return false;
            }
            if (this.rejectedHello(link, message)) return false;
            this.join(link, commands, activeScenePath);
            return true;
        }
        return false;
    }

    private rejectedHello(link: NetworkLink, message: HelloMessage): boolean {
        if (message.protocolVersion !== NETWORK_PROTOCOL_VERSION) {
            this.reject(link, NetworkRejectReason.ProtocolMismatch,
                `the client speaks network protocol version ${message.protocolVersion}, this server speaks version ${NETWORK_PROTOCOL_VERSION}`);
            return true;
        }
        const hash = this.layout.hash;
        if (message.replicationHash !== hash) {
            this.reject(link, NetworkRejectReason.ReplicationMismatch,
                `the client's replicated schemas hash to ${replicationHashText(message.replicationHash)}, this server's to ${replicationHashText(hash)}; both sides must register the same replicated components and fields`);
            return true;
        }
        const inputHash = this.inputLayout.hash;
        if (message.inputCommandHash === inputHash) return false;
        this.reject(link, NetworkRejectReason.InputCommandMismatch,
            `the client's input commands hash to ${replicationHashText(message.inputCommandHash)}, this server's to ${replicationHashText(inputHash)}; both sides must register the same input-command components and load the same InputMap actions`);
        return true;
    }

    private reject(link: NetworkLink, reason: NetworkRejectReason, detail: string): void {
        link.send(this.codec.encode({kind: NetworkMessageKind.Reject, reason, detail}));
        link.close();
    }

    private join(link: NetworkLink, commands: EntityCommandBuffer, activeScenePath: string): void {
        const id = this.nextConnectionId++;
        link.send(this.codec.encode({kind: NetworkMessageKind.Welcome, connectionId: id, scenePath: activeScenePath}));
        this.sendRestartNotice(link);
        const entity = commands.createEntity(connectionEntityName(id), [new NetworkConnection(id)]);
        const connection: NetworkServerConnection = {id, link, entity, inputs: new ConnectionInputCommands()};
        this.joined.push(connection);
        this.connectionsById.set(id, connection);
        this.gameMessages?.joined(connection);
    }

    private sendRestartNotice(link: NetworkLink): void {
        if (this.restartAtMs === undefined || link.state !== NetworkLinkState.Open) return;
        const seconds = Math.max(Math.ceil((this.restartAtMs - this.nowMs()) / MS_PER_SECOND), NO_SECONDS);
        link.send(this.codec.encode({kind: NetworkMessageKind.RestartNotice, seconds}));
    }

    private updateJoined(commands: EntityCommandBuffer, tick: number): void {
        const joined = this.joined;
        let kept = 0;
        for (let i = 0; i < joined.length; i++) {
            const connection = joined[i];
            const link = connection.link;
            link.update();
            this.receiveFromJoined(connection, tick);
            if (link.state !== NetworkLinkState.Closed) {
                joined[kept++] = connection;
                continue;
            }
            this.retire(link);
            this.retiredLateInputCount += connection.inputs.lateInputCount;
            this.retiredEarlyInputCount += connection.inputs.earlyInputCount;
            this.connectionsById.delete(connection.id);
            commands.destroyEntity(connection.entity);
            this.gameMessages?.left(connection, link.closeReason!);
        }
        joined.length = kept;
    }

    private receiveFromJoined(connection: NetworkServerConnection, tick: number): void {
        const link = connection.link;
        for (let payload = link.receive(); payload !== undefined && link.state === NetworkLinkState.Open; payload = link.receive()) {
            const message = decodedOrClosed(this.codec, link, payload, this.gameMessages);
            if (message === undefined) return;
            if (message.kind === NetworkMessageKind.InputCommands && !this.receivedInputCommands(connection, message.payload, tick)) return;
            if (message.kind === NetworkMessageKind.GameMessage) this.gameMessages!.received(connection, message.payload);
        }
    }

    private receivedInputCommands(connection: NetworkServerConnection, body: Uint8Array, tick: number): boolean {
        try {
            connection.inputs.receive(body, tick, this.inputReader, this.inputLayout);
            return true;
        } catch (error) {
            if (!(error instanceof MalformedNetworkMessageError)) throw error;
            connection.link.closeWith(NetworkCloseReason.MalformedMessage, error.message);
            return false;
        }
    }
}
