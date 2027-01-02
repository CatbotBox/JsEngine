import {Input} from "../../src/engine/input";
import type {InputMap} from "../../src/engine/input";
import {
    ActionInput,
    CLOCK_CORRECTION_PER_TICK,
    CLOCK_SNAP_THRESHOLD_SNAPSHOTS,
    ClientGhosts,
    ClientInputCommands,
    DEFAULT_INTERPOLATION_DELAY_SNAPSHOTS,
    InputCommandWriter,
    inputCommandLayoutOf,
    InputMapActionOrder,
    NETWORK_PROTOCOL_VERSION,
    NetworkLink,
    NetworkLinkState,
    NetworkMessageCodec,
    NetworkMessageKind,
    replicationLayoutOf,
    SnapshotReader,
    ticksPerSnapshot,
    writeActionInputValue,
} from "../../src/engine/network";
import type {NetworkClientTransport, NetworkTransportConnection, NetworkTransportHandlers, ReplicationLayout, SnapshotMessage} from "../../src/engine/network";
import type {ComponentSchemaRegistry} from "../../src/engine/scene";
import {MS_PER_SECOND, Random} from "../../src/engine/math";
import {halfSizeUnitsOf, playerSpotSeed, POSITION_STEP_UNITS} from "./loadScenario";
import type {LoadScenario} from "./loadScenario";
import type {SeenTick} from "./loadMessages";
import {WALK_ACTIONS} from "./loadWorld";
import {SeenGhosts} from "./seenGhosts";
import {spotIn} from "./spots";
import {wallClockMs} from "./tickTimes";
import {Walker} from "./walker";
import type {WalkDirection} from "./walker";

const ONE_SECTION = 1;
const ONE_ENTRY = 1;
const DATA_FRAME_KIND = 0;
const FULL_VALUE = 1;
const NO_VALUE = 0;
const TICKS_BETWEEN_SHOWN_SAMPLES = 15;

export const BotAttention = {
    WatchesEverything: "watchesEverything",
    WatchesItself: "watchesItself",
} as const;

export type BotAttention = typeof BotAttention[keyof typeof BotAttention];

export class BotRules {
    public readonly input = new Input();
    public readonly order = new InputMapActionOrder();
    public readonly layout: ReplicationLayout;
    public readonly inputHash: number;
    public readonly ticksPerSnapshot: number;
    public readonly tickMs: number;
    public readonly halfSizeUnits: number;

    public constructor(registry: ComponentSchemaRegistry, inputMap: InputMap, scenario: LoadScenario) {
        this.order.bind(this.input, inputMap);
        this.layout = replicationLayoutOf(registry, POSITION_STEP_UNITS);
        this.inputHash = inputCommandLayoutOf(registry, inputMap).hash;
        this.tickMs = MS_PER_SECOND / scenario.ticksPerSecond;
        this.ticksPerSnapshot = ticksPerSnapshot(this.tickMs, scenario.snapshotsPerSecond);
        this.halfSizeUnits = halfSizeUnitsOf(scenario.place);
    }
}

class ArrivalTimes implements NetworkClientTransport {
    public readonly waitingMs: number[] = [];

    public constructor(private readonly transport: NetworkClientTransport) {
    }

    public connect(url: string, handlers: NetworkTransportHandlers): NetworkTransportConnection {
        return this.transport.connect(url, {
            opened: () => handlers.opened(),
            received: message => {
                if (message[0] === DATA_FRAME_KIND) this.waitingMs.push(wallClockMs());
                handlers.received(message);
            },
            closed: (reason, detail) => handlers.closed(reason, detail),
        });
    }
}

export class Bot {
    public readonly arrivals: SeenTick[] = [];
    public readonly shown: SeenTick[] = [];
    public joinedAfterMs: number | undefined;
    private readonly link = new NetworkLink(() => performance.now());
    private readonly codec = new NetworkMessageCodec();
    private readonly reader = new SnapshotReader();
    private readonly writer = new InputCommandWriter();
    private readonly commands = new ClientInputCommands();
    private readonly clock = new ClientGhosts();
    private readonly actionInput = new ActionInput();
    private readonly seen: SeenGhosts;
    private readonly arrivalTimes: ArrivalTimes;
    private readonly startedAtMs = performance.now();
    private walker: Walker | undefined;
    private connectionId = 0;
    private ticks = 0;
    private saidHello = false;

    public constructor(private readonly rules: BotRules, private readonly attention: BotAttention, private readonly random: Random, transport: NetworkClientTransport, url: string) {
        this.seen = new SeenGhosts(rules.layout);
        this.arrivalTimes = new ArrivalTimes(transport);
        this.link.connect(this.arrivalTimes, url);
    }

    public get receivedBytes(): number {
        return this.link.receivedPayloadBytes;
    }

    public get sentBytes(): number {
        return this.link.sentPayloadBytes;
    }

    public get seenGhosts(): number {
        return this.seen.count;
    }

    public get problem(): string | undefined {
        return this.link.state === NetworkLinkState.Closed ? `${this.link.closeReason}: ${this.link.closeDetail}` : undefined;
    }

    public get watches(): boolean {
        return this.attention === BotAttention.WatchesEverything;
    }

    public leave(): void {
        this.link.close();
    }

    public tick(): void {
        const {link, codec} = this;
        link.update();
        if (link.state === NetworkLinkState.Open && !this.saidHello) {
            this.saidHello = true;
            link.send(codec.encode({kind: NetworkMessageKind.Hello, protocolVersion: NETWORK_PROTOCOL_VERSION, replicationHash: this.rules.layout.hash, inputCommandHash: this.rules.inputHash}));
        }
        for (let payload = link.receive(); payload !== undefined; payload = link.receive()) {
            const arrivedAtMs = this.arrivalTimes.waitingMs.shift()!, message = codec.decode(payload);
            if (message.kind === NetworkMessageKind.Reject) throw new Error(`the server turned a bot away: ${message.detail}`);
            if (message.kind === NetworkMessageKind.Welcome) this.welcome(message.connectionId);
            if (message.kind === NetworkMessageKind.Snapshot) this.receive(message, arrivedAtMs);
        }
        if (this.clock.hasServerTick && link.state === NetworkLinkState.Open) this.play();
    }

    private welcome(connectionId: number): void {
        const {random, rules} = this;
        this.connectionId = connectionId;
        this.commands.reset(connectionId);
        this.walker = new Walker(spotIn(rules.halfSizeUnits, playerSpotSeed(connectionId)), rules.halfSizeUnits, random);
    }

    private receive(snapshot: SnapshotMessage, arrivedAtMs: number): void {
        const {reader, commands, clock} = this;
        commands.receiveReport(snapshot.reportedInputTick, snapshot.inputMarginTicks, snapshot.lateInputCount);
        const tick = reader.begin(snapshot.payload);
        clock.recordNewestServerTick(tick);
        if (this.watches) this.arrivals.push({tick, atMs: arrivedAtMs});
        if (!this.watches && this.seen.ownGhostId !== undefined) return;
        this.seen.read(reader, this.connectionId);
        if (this.seen.ownGhostId !== undefined) this.joinedAfterMs ??= performance.now() - this.startedAtMs;
    }

    private play(): void {
        const {rules, clock, commands} = this, ownGhostId = this.seen.ownGhostId;
        clock.advanceClock(clock.newestServerTick - DEFAULT_INTERPOLATION_DELAY_SNAPSHOTS * rules.ticksPerSnapshot, CLOCK_SNAP_THRESHOLD_SNAPSHOTS * rules.ticksPerSnapshot, CLOCK_CORRECTION_PER_TICK);
        if (this.watches && this.ticks++ % TICKS_BETWEEN_SHOWN_SAMPLES === 0) this.shown.push({tick: clock.clockTick, atMs: wallClockMs()});
        if (ownGhostId !== undefined) {
            this.steer(this.walker!.step(rules.tickMs / MS_PER_SECOND));
            if (commands.isSendDue) this.send(ownGhostId, commands.predictedTick);
        }
        commands.advance(clock.newestServerTick, this.link.roundTripMs, rules.tickMs);
    }

    private steer({x, y}: WalkDirection): void {
        const {input} = this.rules;
        const press = (action: string, isPressed: boolean): void => void writeActionInputValue(this.actionInput, input.action(action), isPressed ? FULL_VALUE : NO_VALUE);
        press(WALK_ACTIONS.left, x < 0);
        press(WALK_ACTIONS.right, x > 0);
        press(WALK_ACTIONS.up, y < 0);
        press(WALK_ACTIONS.down, y > 0);
    }

    private send(ownGhostId: number, tick: number): void {
        const {writer, clock, rules, commands} = this, {viewTick} = clock;
        writer.begin(tick, clock.newestServerTick, viewTick, ONE_SECTION);
        writer.actionInputSection(rules.order.count, ONE_ENTRY);
        writer.actionInput(ownGhostId, this.actionInput, rules.order);
        const body = writer.finish();
        this.link.send(this.codec.encode({kind: NetworkMessageKind.InputCommands, payload: body}));
        commands.recordSent(tick, body, viewTick);
    }
}
