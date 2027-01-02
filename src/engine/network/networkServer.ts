import {Resource} from "../core/resource";
import type {Entity} from "../core/entity";
import type {EntityCommandBuffer} from "../core/entityCommandBuffer";
import type {InputMap} from "../input/inputMap";
import {MS_PER_SECOND} from "../math/units";
import type {ComponentSchemaRegistry} from "../scene/componentSchemaRegistry";
import type {ConnectionInputCommands} from "./connectionInputCommands";
import {encodedGameMessage, GameMessageReceivers} from "./gameMessageKinds";
import type {GameMessageKind, GameMessageReceiver} from "./gameMessageKinds";
import {JoinedConnection} from "./joinedConnection";
import type {JoinedPlayer} from "./joinedConnection";
import {PendingJoin} from "./pendingJoin";
import type {ServerIdentity} from "./serverIdentity";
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
import type {HelloMessage, KindMessage, NetworkMessage, PlayerProofMessage} from "./networkMessages";
import {decodedOrClosed} from "./networkMessageReceiving";
import {DEFAULT_CONNECTION_LIMITS, positionQuantizeStepOf} from "./networkSettings";
import type {NetworkSettings} from "./networkSettings";
import type {NetworkStats} from "./networkStats";
import {encodedPrivateState} from "./privateState";
import type {PrivateEntry} from "./privateState";
import {KIND_OFFSET} from "./networkPayload";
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
    readonly playerId: string;
    readonly isAway: boolean;
    readonly awayMs: number;
    readonly rejoins: number;
}

export interface ServerConnectionLimits {
    readonly maxConnections: number;
    readonly maxConnectionsPerAddress: number;
    readonly maxJoining: number;
    readonly joinTimeoutMs: number;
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
const NO_MS = 0;
const NO_LIMIT = 0;
const NO_PENDING = 0;
const ONE_PENDING = 1;
const FIRST_PENDING = 0;
const ANSWERS_PER_TICK = 16;
const PLAYER_TAG_BYTES = 16;
const NO_MOVE_CODE = "";
const JOIN_TIMEOUT_DETAIL = "did not finish joining in time";
const JOINING_CROWD_DETAIL = "gave its place to somebody who began to join later";
const FULL_TEXT = "This server is full right now. Please try again in a few minutes.";
const TOO_MANY_FROM_HERE_TEXT = "Too many players are connected from your network. Please close another one first.";
const ELSEWHERE_TEXT = "You are playing in another window or on another device now.";
const MOVED_TEXT = "Your character has moved to another device.";
const PLAYER_NEEDED_TEXT = "This server knows its players by a key, and this game sent none. Please reload the page.";
const NOT_PROVEN_TEXT = "This browser could not show that the character is yours. Please try again.";
const WRONG_CODE_TEXT = "This code is not valid. It may have been used already, or its time is over.";
const TOO_MANY_TRIES_TEXT = "Too many codes were tried. Please wait a few minutes.";
const TOO_MANY_NEW_TEXT = "Many new players have started here just now. Please try again in a while.";

function unsetClock(): number {
    return UNSET_CLOCK_MS;
}

function refusalTextOf(reason: NetworkRejectReason): string {
    switch (reason) {
        case NetworkRejectReason.ServerFull:
            return FULL_TEXT;
        case NetworkRejectReason.TooManyFromHere:
            return TOO_MANY_FROM_HERE_TEXT;
        case NetworkRejectReason.PlayingElsewhere:
            return ELSEWHERE_TEXT;
        case NetworkRejectReason.PlayerMoved:
            return MOVED_TEXT;
        case NetworkRejectReason.MoveCodeWrong:
            return WRONG_CODE_TEXT;
        case NetworkRejectReason.TooManyMoveTries:
            return TOO_MANY_TRIES_TEXT;
        case NetworkRejectReason.TooManyNewPlayers:
            return TOO_MANY_NEW_TEXT;
        case NetworkRejectReason.PlayerNeeded:
            return PLAYER_NEEDED_TEXT;
        default:
            return NOT_PROVEN_TEXT;
    }
}

function saidGoodbye(closedLink: NetworkLink): boolean {
    for (let payload = closedLink.receive(); payload !== undefined; payload = closedLink.receive()) if (payload[KIND_OFFSET] === NetworkMessageKind.Leave) return true;
    return false;
}

function connectionEntityName(id: number): string {
    return `NetworkConnection ${id}`;
}

export function replicationHashText(hash: number): string {
    return `0x${hash.toString(HASH_RADIX).padStart(HASH_DIGITS, "0")}`;
}

class RefusedConnection implements NetworkTransportHandlers {
    public constructor(private readonly link: NetworkLink, private readonly refuse: () => void) {
    }

    public opened(): void {
        this.link.opened();
        this.refuse();
    }

    public received(): void {
    }

    public closed(): void {
    }
}

export class NetworkServer extends Resource {
    public gameMessages: ServerGameMessageHandlers | undefined;
    public identity: ServerIdentity | undefined;
    private readonly receivers = new GameMessageReceivers<NetworkServerConnection>();
    private limits: ServerConnectionLimits = DEFAULT_CONNECTION_LIMITS;
    private readonly oversizeReported = new Set<number>();
    private answersLeft = ANSWERS_PER_TICK;
    private _droppedMessageCount = 0;
    private listener: NetworkListener | undefined;
    private settings: NetworkLinkSettings = DEFAULT_NETWORK_LINK_SETTINGS;
    private clientLimits: ReceiveLimits = DEFAULT_CLIENT_RECEIVE_LIMITS;
    private nowMs: () => number = unsetClock;
    private readonly pending: PendingJoin[] = [];
    private readonly joined: JoinedConnection[] = [];
    private nextConnectionId = FIRST_CONNECTION_ID;
    private announcedScenePath = NO_SCENE_PATH;
    private restartAtMs: number | undefined;
    private readonly codec = new NetworkMessageCodec();
    private readonly layouts = new ReplicationLayoutCache();
    private layout: ReplicationLayout = this.layouts.layoutFor(NO_REGISTRY);
    private readonly inputLayouts = new InputCommandLayoutCache();
    private inputLayout: InputCommandLayout = this.inputLayouts.layoutFor(NO_REGISTRY, NO_INPUT_MAP);
    private readonly inputReader = new InputCommandReader();
    private readonly connectionsById = new Map<number, JoinedConnection>();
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
        for (let i = 0; i < this.pending.length; i++) total += this.pending[i].link.sentPayloadBytes;
        for (let i = 0; i < this.joined.length; i++) if (!this.joined[i].isAway) total += this.joined[i].link.sentPayloadBytes;
        return total;
    }

    public get receivedPayloadBytes(): number {
        let total = this.retiredReceivedBytes;
        for (let i = 0; i < this.pending.length; i++) total += this.pending[i].link.receivedPayloadBytes;
        for (let i = 0; i < this.joined.length; i++) if (!this.joined[i].isAway) total += this.joined[i].link.receivedPayloadBytes;
        return total;
    }

    public get meanRoundTripMs(): number {
        let total = 0, measured = 0;
        for (let i = 0; i < this.joined.length; i++) {
            const roundTripMs = this.joined[i].link.roundTripMs;
            if (this.joined[i].isAway || !Number.isFinite(roundTripMs)) continue;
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

    public mustReleaseInputsOf(connectionId: number): boolean {
        return this.connectionsById.get(connectionId)?.mustReleaseInputs === true;
    }

    public markInputsReleased(): void {
        for (let i = 0; i < this.joined.length; i++) this.joined[i].mustReleaseInputs = false;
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

    public get droppedMessageCount(): number {
        return this._droppedMessageCount;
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

    public receive<T>(kind: GameMessageKind<T>, receive: GameMessageReceiver<NetworkServerConnection, T>): void {
        this.receivers.add(kind, receive);
    }

    public send<T>(connection: NetworkServerConnection, kind: GameMessageKind<T>, value: T): boolean {
        return this.sendKind(connection, kind, encodedGameMessage(kind, value));
    }

    public sendToAll<T>(kind: GameMessageKind<T>, value: T): void {
        const payload = encodedGameMessage(kind, value);
        for (const connection of this.joined) this.sendKind(connection, kind, payload);
    }

    public unsentPrivateState(connectionId: number, entries: readonly PrivateEntry[]): readonly PrivateEntry[] {
        const link = this.connectionsById.get(connectionId)?.link;
        if (entries.length === 0 || link?.state !== NetworkLinkState.Open) return entries;
        const message = this.codec.encode({kind: NetworkMessageKind.PrivateState, payload: encodedPrivateState(entries)});
        if (message.length <= link.maxPayloadBytes) {
            link.send(message);
            return [];
        }
        if (entries.length > 1) return entries.flatMap(entry => this.unsentPrivateState(connectionId, [entry]));
        if (!this.oversizeReported.has(connectionId)) console.error(`PrivateSendSystem: ${entries[0].component.schema.name} of ghost ${entries[0].ghostId} takes ${message.length} bytes, more than the ${link.maxPayloadBytes} of a message to connection ${connectionId}; its owner doesn't see it until it is smaller`);
        this.oversizeReported.add(connectionId);
        return entries;
    }

    public dismiss(connection: NetworkServerConnection, text: string): void {
        if (connection.link.state === NetworkLinkState.Open) this.reject(connection.link, NetworkRejectReason.Dismissed, text);
        else this.connectionsById.get(connection.id)!.leftOnPurpose = true;
    }

    public close(): void {
        for (const {link} of this.pending) link.close();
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
        this.limits = settings ?? DEFAULT_CONNECTION_LIMITS;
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
        const link = new NetworkLink(this.nowMs, this.settings, this.clientLimits), address = connection.clientAddressOrNone;
        link.accept(connection);
        const {maxJoining, maxConnectionsPerAddress} = this.limits;
        if (address !== undefined && maxConnectionsPerAddress !== NO_LIMIT && this.connectionsFrom(address) >= maxConnectionsPerAddress) {
            return new RefusedConnection(link, () => this.refuse(link, NetworkRejectReason.TooManyFromHere));
        }
        if (maxJoining !== NO_LIMIT && this.pending.length >= maxJoining) {
            const crowding = this.crowdingJoin();
            crowding.link.closeWith(NetworkCloseReason.TimedOut, JOINING_CROWD_DETAIL);
            this.retire(crowding.link);
            this.pending.splice(this.pending.indexOf(crowding), 1);
        }
        this.pending.push(new PendingJoin(link, address, this.nowMs()));
        return link;
    }

    private crowdingJoin(): PendingJoin {
        const pendingByAddress = new Map<string | undefined, number>();
        for (const join of this.pending) pendingByAddress.set(join.addressOrNone, (pendingByAddress.get(join.addressOrNone) ?? NO_PENDING) + ONE_PENDING);
        let crowding = this.pending[FIRST_PENDING];
        for (const join of this.pending) if (this.crowdsMoreThan(join, crowding, pendingByAddress)) crowding = join;
        return crowding;
    }

    private crowdsMoreThan(join: PendingJoin, crowding: PendingJoin, pendingByAddress: Map<string | undefined, number>): boolean {
        const joinShare = pendingByAddress.get(join.addressOrNone)!, crowdingShare = pendingByAddress.get(crowding.addressOrNone)!;
        if (joinShare !== crowdingShare) return joinShare > crowdingShare;
        const joinIsSilent = join.challengedOrNone === undefined, crowdingIsSilent = crowding.challengedOrNone === undefined;
        return joinIsSilent && !crowdingIsSilent;
    }

    private connectionsFrom(address: string): number {
        let count = 0;
        for (const {addressOrNone, link} of this.pending) if (addressOrNone === address && link.state !== NetworkLinkState.Closed) count++;
        for (const {addressOrNone, link} of this.joined) if (addressOrNone === address && link.state !== NetworkLinkState.Closed) count++;
        return count;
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

    private placesOf(address: string): number {
        return this.joined.filter(({addressOrNone}) => addressOrNone === address).length;
    }

    private updatePending(commands: EntityCommandBuffer, activeScenePath: string): void {
        const pending = this.pending, nowMs = this.nowMs();
        this.answersLeft = ANSWERS_PER_TICK;
        let kept = 0;
        for (let i = 0; i < pending.length; i++) {
            const join = pending[i], {link} = join;
            link.update();
            if (this.handshake(join, commands, activeScenePath)) continue;
            if (this.limits.joinTimeoutMs !== NO_MS && join.waitedMs(nowMs) > this.limits.joinTimeoutMs) link.closeWith(NetworkCloseReason.TimedOut, JOIN_TIMEOUT_DETAIL);
            if (link.state === NetworkLinkState.Closed) this.retire(link);
            else pending[kept++] = join;
        }
        pending.length = kept;
    }

    private retire(link: NetworkLink): void {
        this.retiredSentBytes += link.sentPayloadBytes;
        this.retiredReceivedBytes += link.receivedPayloadBytes;
    }

    private handshake(join: PendingJoin, commands: EntityCommandBuffer, activeScenePath: string): boolean {
        const {link} = join;
        while (link.state === NetworkLinkState.Open && this.answersLeft > 0) {
            const payload = link.receive();
            if (payload === undefined) return false;
            const message = decodedOrClosed(this.codec, link, payload);
            if (message === undefined) return false;
            const expected = join.challengedOrNone === undefined ? NetworkMessageKind.Hello : NetworkMessageKind.PlayerProof;
            if (message.kind !== expected) {
                link.closeWith(NetworkCloseReason.MalformedMessage, `received a message of kind ${message.kind} while joining, expected kind ${expected}`);
                return false;
            }
            if (this.joinsWith(join, message, commands, activeScenePath)) return true;
        }
        return false;
    }

    private joinsWith(join: PendingJoin, message: NetworkMessage, commands: EntityCommandBuffer, activeScenePath: string): boolean {
        if (message.kind === NetworkMessageKind.PlayerProof) return this.joinsWithProof(join, message, commands, activeScenePath);
        if (message.kind !== NetworkMessageKind.Hello || this.rejectedHello(join.link, message)) return false;
        const {identity} = this, tag = message.playerTagOrNone;
        if (identity === undefined) return this.joinsAs(undefined, join, commands, activeScenePath);
        if (tag?.length !== PLAYER_TAG_BYTES) {
            this.refuse(join.link, NetworkRejectReason.PlayerNeeded);
            return false;
        }
        const challenge = identity.challengeFor(tag);
        join.challengedOrNone = {tag, challenge};
        join.link.send(this.codec.encode({kind: NetworkMessageKind.PlayerChallenge, ...challenge}));
        return false;
    }

    private joinsWithProof(join: PendingJoin, proof: PlayerProofMessage, commands: EntityCommandBuffer, activeScenePath: string): boolean {
        const {tag, challenge} = join.challengedOrNone!;
        this.answersLeft--;
        const admitted = this.identity!.admit(tag, challenge, proof, join.addressOrNone);
        if (typeof admitted === "number") {
            this.refuse(join.link, admitted);
            return false;
        }
        const player: JoinedPlayer = {id: admitted.playerId, tag: admitted.tag};
        const present = this.joined.find(({playerId}) => playerId === player.id);
        if (present === undefined) return this.joinsAs(player, join, commands, activeScenePath);
        this.handOver(present, player, join, activeScenePath);
        return true;
    }

    private handOver(connection: JoinedConnection, player: JoinedPlayer, {link, addressOrNone}: PendingJoin, activeScenePath: string): void {
        if (!connection.isAway) {
            const old = connection.link, wasMoved = connection.playerOrNone!.tag.some((byte, index) => byte !== player.tag[index]);
            if (old.state === NetworkLinkState.Open) this.refuse(old, wasMoved ? NetworkRejectReason.PlayerMoved : NetworkRejectReason.PlayingElsewhere);
            this.sayGoodbye(connection);
        }
        connection.comeBack(link, addressOrNone, player);
        this.welcome(connection, activeScenePath);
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

    private refuse(link: NetworkLink, reason: NetworkRejectReason): void {
        this.reject(link, reason, refusalTextOf(reason));
    }

    private reject(link: NetworkLink, reason: NetworkRejectReason, detail: string): void {
        link.send(this.codec.encode({kind: NetworkMessageKind.Reject, reason, detail}));
        link.close();
    }

    private joinsAs(playerOrNone: JoinedPlayer | undefined, {link, addressOrNone}: PendingJoin, commands: EntityCommandBuffer, activeScenePath: string): boolean {
        const {maxConnections, maxConnectionsPerAddress} = this.limits;
        if (addressOrNone !== undefined && maxConnectionsPerAddress !== NO_LIMIT && this.placesOf(addressOrNone) >= maxConnectionsPerAddress) {
            this.refuse(link, NetworkRejectReason.TooManyFromHere);
            return false;
        }
        if (maxConnections !== NO_LIMIT && this.joined.length >= maxConnections) {
            this.refuse(link, NetworkRejectReason.ServerFull);
            return false;
        }
        const id = this.nextConnectionId++, entity = commands.createEntity(connectionEntityName(id), [new NetworkConnection(id)]);
        const connection = new JoinedConnection(id, entity, link, addressOrNone, playerOrNone, this.nowMs);
        this.joined.push(connection);
        this.connectionsById.set(id, connection);
        this.welcome(connection, activeScenePath);
        return true;
    }

    private welcome(connection: JoinedConnection, activeScenePath: string): void {
        connection.link.send(this.codec.encode({kind: NetworkMessageKind.Welcome, connectionId: connection.id, scenePath: activeScenePath}));
        this.sendRestartNotice(connection.link);
        this.gameMessages?.joined(connection);
    }

    private sendRestartNotice(link: NetworkLink): void {
        if (this.restartAtMs === undefined || link.state !== NetworkLinkState.Open) return;
        const seconds = Math.max(Math.ceil((this.restartAtMs - this.nowMs()) / MS_PER_SECOND), NO_SECONDS);
        link.send(this.codec.encode({kind: NetworkMessageKind.RestartNotice, seconds}));
    }

    private updateJoined(commands: EntityCommandBuffer, tick: number): void {
        const joined = this.joined, rejoinMs = this.identity?.rejoinMs ?? NO_MS;
        let kept = 0;
        for (let i = 0; i < joined.length; i++) {
            const connection = joined[i];
            if (!connection.isAway) {
                connection.link.update();
                this.receiveFromJoined(connection, tick);
            }
            if (connection.link.state !== NetworkLinkState.Closed || this.waitsFor(connection, rejoinMs)) {
                joined[kept++] = connection;
                continue;
            }
            if (!connection.isAway) this.sayGoodbye(connection);
            this.connectionsById.delete(connection.id);
            this.oversizeReported.delete(connection.id);
            commands.destroyEntity(connection.entity);
        }
        joined.length = kept;
    }

    private waitsFor(connection: JoinedConnection, rejoinMs: number): boolean {
        const wasEndedHere = connection.link.closeReason === NetworkCloseReason.ClosedLocally;
        if (connection.playerOrNone === undefined || connection.leftOnPurpose || wasEndedHere || rejoinMs === NO_MS) return false;
        if (!connection.isAway) {
            this.sayGoodbye(connection);
            connection.goAway();
        }
        return connection.awayMs < rejoinMs;
    }

    private sayGoodbye(connection: JoinedConnection): void {
        this.retire(connection.link);
        this.retiredLateInputCount += connection.inputs.lateInputCount;
        this.retiredEarlyInputCount += connection.inputs.earlyInputCount;
        this.gameMessages?.left(connection, connection.link.closeReason!);
    }

    private receiveFromJoined(connection: JoinedConnection, tick: number): void {
        const link = connection.link;
        if (link.state === NetworkLinkState.Closed) {
            connection.leftOnPurpose = saidGoodbye(link);
            return;
        }
        for (let payload = link.receive(); payload !== undefined && link.state === NetworkLinkState.Open; payload = link.receive()) {
            const message = decodedOrClosed(this.codec, link, payload, this.gameMessages);
            if (message === undefined) return;
            if (message.kind === NetworkMessageKind.InputCommands && !this.receivedInputCommands(connection, message.payload, tick)) return;
            if (message.kind === NetworkMessageKind.GameMessage) this.gameMessages!.received(connection, message.payload);
            if (message.kind === NetworkMessageKind.KindMessage && !this.receivedKind(connection, message)) return;
            if (message.kind === NetworkMessageKind.MoveCodeRequest) this.answerMoveCodeRequest(connection);
            if (message.kind !== NetworkMessageKind.Leave) continue;
            connection.leftOnPurpose = true;
            link.close();
        }
    }

    private answerMoveCodeRequest({link, playerOrNone}: JoinedConnection): void {
        const moveOrNone = playerOrNone === undefined ? undefined : this.identity?.newMoveCodeFor(playerOrNone.tag);
        link.send(this.codec.encode({kind: NetworkMessageKind.MoveCode, code: moveOrNone?.code ?? NO_MOVE_CODE, validMs: moveOrNone?.validMs ?? NO_MS}));
    }

    private receivedKind(connection: JoinedConnection, {number, payload}: KindMessage): boolean {
        const kind = this.receivers.kindOf(number);
        try {
            if (kind === undefined) throw new MalformedNetworkMessageError(`received a game message with the number ${number}, which this server does not receive`);
            if (connection.messageAllowances.takes(kind)) this.receivers.deliver(number, payload, connection);
            else this._droppedMessageCount++;
            return true;
        } catch (error) {
            if (!(error instanceof MalformedNetworkMessageError)) throw error;
            connection.link.closeWith(NetworkCloseReason.MalformedMessage, error.message);
            return false;
        }
    }

    private sendKind({link}: NetworkServerConnection, {number}: Pick<GameMessageKind<unknown>, "number">, payload: Uint8Array): boolean {
        if (link.state !== NetworkLinkState.Open) return false;
        link.send(this.codec.encode({kind: NetworkMessageKind.KindMessage, number, payload}));
        return true;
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
