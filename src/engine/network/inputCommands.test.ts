import {describe, expect, test} from "../testing/harness";
import {BeforeTranslationSystemGroup, createSystems, INCLUDING_DISABLED, NetworkRoles, System} from "../core";
import type {SystemCtor, World} from "../core";
import {EntityCommandBufferSystem} from "../core/entityCommandBufferSystem";
import {Input} from "../input/input";
import {inputMapOf} from "../input/inputMapDefinitions";
import {resolveInputActions} from "../input/inputActionResolution";
import type {InputMap} from "../input/inputMap";
import type {ResolvedInputActions} from "../input/inputActionResolution";
import {Key} from "../input/key";
import {InputCommandRig, ownedGhostsIn, PILOT_ACTIONS, pilotInputMap} from "../testing/inputCommandRig";
import {pressKey, releaseKey} from "../testing/keyPresses";
import type {MemoryNetworkConditions} from "../testing/memoryNetwork";
import type {ClientSession} from "../testing/networkSessions";
import {ReplicationRig} from "../testing/replicationRig";
import {AIM_ANGLE_STEP, Aim, replicationRegistry} from "../testing/replicationComponents";
import {probeLayout} from "../testing/snapshotProbe";
import type {DeepReadonly} from "../util/tokenUtils";
import {ACTION_HELD, ActionInput, actionInputHeld, actionInputValue, sizeActionInput} from "./actionInput";
import type {ReadonlyActionInput} from "./actionInput";
import {localGhostOwnerOf} from "./localGhostOwner";
import {ClientInputCommands, INPUT_MARGIN_DEADBAND_TICKS, NO_PREDICTED_TICK, TARGET_INPUT_MARGIN_TICKS} from "./clientInputCommands";
import {INPUT_BUFFER_CAPACITY_TICKS} from "./connectionInputCommands";
import {GhostOwner, NO_GHOST_OWNER} from "./ghostOwner";
import {InputCommandWriter, NO_VIEW_TICK} from "./inputCommandCodec";
import {inputCommandLayoutOf} from "./inputCommandLayout";
import {InputCommandSendSystem} from "./inputCommandSendSystem";
import {InputMapActionOrder} from "./inputMapActionOrder";
import {NetworkCloseReason} from "./networkCloseReason";
import {NetworkClientState} from "./networkClient";
import {NetworkLink, NetworkLinkState} from "./networkLink";
import {NetworkMessageCodec} from "./networkMessageCodec";
import {NETWORK_PROTOCOL_VERSION, NetworkMessageKind, NetworkRejectReason} from "./networkMessages";
import {NetworkStats} from "./networkStats";

interface PilotInput {
    readonly right: boolean;
    readonly left: boolean;
    readonly fire: boolean;
    readonly throttle: number;
    readonly angle: number;
    readonly firing: boolean;
    readonly label: string;
}

type PilotActions = ResolvedInputActions<typeof PILOT_ACTIONS>;

interface Pilot {
    readonly session: ClientSession;
    readonly sentLog: SentInputLog;
    readonly actions: PilotActions;
}

interface MarginSample {
    readonly serverTick: number;
    readonly marginTicks: number;
}

interface HeldActions {
    readonly right?: boolean;
    readonly left?: boolean;
    readonly fire?: boolean;
}

const SERVER_RESOLUTION_ORDER = {fire: "fire", throttle: "throttle", right: "right", left: "left"} as const;
const ONE_WAY_LATENCY_MS = 75;
const JITTER_MS = 20;
const LATENT_CONDITIONS: MemoryNetworkConditions = {oneWayLatencyMs: ONE_WAY_LATENCY_MS, jitterMs: JITTER_MS, lossFraction: 0, retransmitDelayMs: 0};
const ANGLE_PER_TICK = 0.0173;
const ANGLE_PERIOD_TICKS = 97;
const FIRING_PERIOD_TICKS = 5;
const FIRING_TICKS = 2;
const CLIENT_LABEL = "client only";
const NO_LABEL = "";
const SETTLE_TICKS = 300;
const END_TICK = 600;
const PRESS_RIGHT_TICK = 320;
const PRESS_FIRE_TICK = 360;
const RELEASE_RIGHT_TICK = 400;
const RELEASE_FIRE_TICK = 410;
const PRESS_LEFT_TICK = 450;
const THROTTLE_TICK = 470;
const RELEASE_LEFT_TICK = 520;
const THROTTLE_RELEASE_TICK = 540;
const THROTTLE_VALUE = 0.37;
const THROTTLE_STEPS = 94;
const ACTION_VALUE_STEPS = 255;
const NOT_HELD = false;
const NO_THROTTLE = 0;
const MIN_SENT_FRACTION = 0.9;
const MAX_SETTLED_LEAD_SPREAD_TICKS = 2;
const TWO_CLIENT_HOLD_TICKS = 120;
const JOIN_TICKS = 30;
const PILOT_READY_TICKS = 10;
const ONE_INPUT = 1;
const NO_INPUTS = 0;
const IDLE_CLIENT_TICKS = 120;
const FAR_AHEAD_TICKS = INPUT_BUFFER_CAPACITY_TICKS + 5;
const MALFORMED_TICK_ZERO_BODY = [0];
const NO_ACK = 0;
const ONE_SECTION = 1;
const ONE_ENTRY = 1;
const HANDSHAKE_TICKS = 20;

function pilotInputOf(actions: PilotActions, input: ReadonlyActionInput, aim: DeepReadonly<Aim>): PilotInput {
    return {
        right: actionInputHeld(input, actions.right),
        left: actionInputHeld(input, actions.left),
        fire: actionInputHeld(input, actions.fire),
        throttle: actionInputValue(input, actions.throttle),
        angle: aim.angle,
        firing: aim.firing,
        label: aim.label,
    };
}

function quantizedAngle(angle: number): number {
    return Math.round(angle / AIM_ANGLE_STEP) * AIM_ANGLE_STEP;
}

const PILOT_ROWS = {read: {owner: GhostOwner, input: ActionInput, aim: Aim}};

class ServerInputLog extends System {
    public readonly byOwner = new Map<number, Map<number, PilotInput>>();
    private readonly pilots = this.createEntityQuery([GhostOwner, ActionInput, Aim]);
    private actions: ResolvedInputActions<typeof SERVER_RESOLUTION_ORDER> | undefined;

    public override networkRoles(): NetworkRoles {
        return NetworkRoles.Server;
    }

    protected override onCreate(): void {
        this.actions = resolveInputActions(this.world, SERVER_RESOLUTION_ORDER);
    }

    public onUpdate(): void {
        const tick = this.world.time.tickCount, actions = this.actions!;
        this.pilots.stream(PILOT_ROWS).consume(({owner, input, aim}) => {
            let log = this.byOwner.get(owner.connectionId);
            if (log === undefined) {
                log = new Map();
                this.byOwner.set(owner.connectionId, log);
            }
            log.set(tick, pilotInputOf(actions, input, aim));
        });
    }

    public logOf(connectionId: number): Map<number, PilotInput> {
        return this.byOwner.get(connectionId)!;
    }
}

class AimWriter extends System {
    private readonly pilots = this.createEntityQuery([GhostOwner, Aim]);

    public override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    public onUpdate(): void {
        const tick = this.world.time.tickCount, local = localGhostOwnerOf(this.world);
        this.pilots.stream({read: {owner: GhostOwner}, write: {aim: Aim}}, INCLUDING_DISABLED).consume(({owner, aim}) => {
            if (owner.connectionId !== local) return;
            aim.angle = (tick % ANGLE_PERIOD_TICKS) * ANGLE_PER_TICK;
            aim.firing = tick % FIRING_PERIOD_TICKS < FIRING_TICKS;
            aim.label = CLIENT_LABEL;
        });
    }
}

class SentInputLog extends System {
    public readonly sent = new Map<number, PilotInput>();
    public readonly labels: string[] = [];
    private readonly pilots = this.createEntityQuery([GhostOwner, ActionInput, Aim]);
    private actions: PilotActions | undefined;
    private lastSentTick = NO_PREDICTED_TICK;

    public override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    public override updateAfter(): readonly SystemCtor<System>[] {
        return [InputCommandSendSystem];
    }

    public override updateBefore(): readonly SystemCtor<System>[] {
        return [EntityCommandBufferSystem];
    }

    protected override onCreate(): void {
        this.actions = resolveInputActions(this.world, PILOT_ACTIONS);
    }

    public onUpdate(): void {
        const sentTick = this.world.resources.tryGet(ClientInputCommands)?.lastSentInputTick ?? NO_PREDICTED_TICK;
        if (sentTick === this.lastSentTick || sentTick === NO_PREDICTED_TICK) return;
        this.lastSentTick = sentTick;
        const local = localGhostOwnerOf(this.world), actions = this.actions!;
        this.pilots.stream(PILOT_ROWS, INCLUDING_DISABLED).consume(({owner, input, aim}) => {
            if (owner.connectionId !== local) return;
            this.labels.push(aim.label);
            this.sent.set(sentTick, {...pilotInputOf(actions, input, aim), angle: quantizedAngle(aim.angle), label: NO_LABEL});
        });
    }
}

function addPilot(rig: InputCommandRig): Pilot {
    const session = rig.addClient();
    createSystems(session.world, [AimWriter, SentInputLog], NetworkRoles.Client);
    return {session, sentLog: session.world.getOrCreateSystem(SentInputLog), actions: resolveInputActions(session.world, PILOT_ACTIONS)};
}

function serverLogOf(rig: InputCommandRig): ServerInputLog {
    createSystems(rig.serverWorld, [ServerInputLog], NetworkRoles.Server);
    return rig.serverWorld.getOrCreateSystem(ServerInputLog);
}

function setThrottle(world: World, actions: PilotActions, value: number): void {
    world.resources.getOrCreate(Input).applyPadBindingState(actions.throttle, NOT_HELD, value);
}

function scriptPilot(pilot: Pilot, tick: number): void {
    const world = pilot.session.world;
    if (tick === PRESS_RIGHT_TICK) pressKey(world, Key.D);
    if (tick === PRESS_FIRE_TICK) pressKey(world, Key.Space);
    if (tick === RELEASE_RIGHT_TICK) releaseKey(world, Key.D);
    if (tick === RELEASE_FIRE_TICK) releaseKey(world, Key.Space);
    if (tick === PRESS_LEFT_TICK) pressKey(world, Key.A);
    if (tick === THROTTLE_TICK) setThrottle(world, pilot.actions, THROTTLE_VALUE);
    if (tick === RELEASE_LEFT_TICK) releaseKey(world, Key.A);
    if (tick === THROTTLE_RELEASE_TICK) setThrottle(world, pilot.actions, NO_THROTTLE);
}

function ghostIdOwnedBy(world: World, connectionId: number): number {
    return ownedGhostsIn(world).find(ghost => ghost.ownerId === connectionId)!.ghostId;
}

class RawInputClient {
    public connectionId = NO_GHOST_OWNER;
    public readonly link: NetworkLink;
    private helloSent = false;
    private readonly codec = new NetworkMessageCodec();
    private readonly writer = new InputCommandWriter();
    private readonly order = new InputMapActionOrder();
    private readonly input = new Input();
    private readonly actions: PilotActions;
    private readonly map: InputMap = pilotInputMap();

    public constructor(private readonly rig: InputCommandRig) {
        const sessions = rig.rig.sessions;
        this.link = new NetworkLink(sessions.network.now);
        this.link.connect(sessions.network.clientTransport, rig.rig.server.url);
        this.order.bind(this.input, this.map);
        this.actions = {left: this.input.action("left"), right: this.input.action("right"), fire: this.input.action("fire"), throttle: this.input.action("throttle")};
    }

    public pump(): void {
        const link = this.link;
        link.update();
        if (link.state === NetworkLinkState.Open && !this.helloSent) {
            this.helloSent = true;
            link.send(this.codec.encode({
                kind: NetworkMessageKind.Hello,
                protocolVersion: NETWORK_PROTOCOL_VERSION,
                replicationHash: probeLayout().hash,
                inputCommandHash: inputCommandLayoutOf(replicationRegistry(), this.map).hash,
            }));
        }
        for (let payload = link.receive(); payload !== undefined; payload = link.receive()) {
            const message = this.codec.decode(payload);
            if (message.kind === NetworkMessageKind.Welcome) this.connectionId = message.connectionId;
        }
    }

    public run(ticks: number): void {
        for (let i = 0; i < ticks; i++) {
            this.rig.tick();
            this.pump();
        }
    }

    public sendHeld(tick: number, ghostId: number, held: HeldActions): void {
        const input = new ActionInput();
        sizeActionInput(input, this.order.count);
        if (held.right === true) input.held[this.actions.right] = ACTION_HELD;
        if (held.left === true) input.held[this.actions.left] = ACTION_HELD;
        if (held.fire === true) input.held[this.actions.fire] = ACTION_HELD;
        for (let i = 0; i < input.held.length; i++) input.values[i] = input.held[i] * ACTION_VALUE_STEPS;
        const writer = this.writer;
        writer.begin(tick, NO_ACK, NO_VIEW_TICK, ONE_SECTION);
        writer.actionInputSection(this.order.count, ONE_ENTRY);
        writer.actionInput(ghostId, input, this.order);
        this.sendBody(writer.finish());
    }

    public sendBody(body: Uint8Array): void {
        this.link.send(this.codec.encode({kind: NetworkMessageKind.InputCommands, payload: body}));
    }
}

function heldOf(input: PilotInput | undefined): HeldActions | undefined {
    return input === undefined ? undefined : {right: input.right, left: input.left, fire: input.fire};
}

describe("input commands over a 150 ms round trip with jitter", () => {
    test("the predicted tick settles ahead of the server, inputs arrive within the target margin, and each server tick applies what the client sent for it", () => {
        const rig = new InputCommandRig(LATENT_CONDITIONS);
        const serverLog = serverLogOf(rig);
        const pilot = addPilot(rig);
        const margins: MarginSample[] = [];
        const leads: number[] = [];
        let newestInputTick = NO_PREDICTED_TICK;
        let lateAtSettle = Number.NaN;
        for (let tick = 1; tick <= END_TICK; tick++) {
            scriptPilot(pilot, tick);
            rig.tick();
            const connection = rig.rig.server.server.connections[0];
            if (connection !== undefined && connection.inputs.newestInputTick !== newestInputTick) {
                newestInputTick = connection.inputs.newestInputTick;
                margins.push({serverTick: rig.serverTick, marginTicks: connection.inputs.lastMarginTicks});
            }
            if (tick === SETTLE_TICKS) lateAtSettle = rig.rig.server.server.lateInputCount;
            if (tick > SETTLE_TICKS) leads.push(pilot.session.world.resources.get(ClientInputCommands).predictedTick - rig.serverTick);
        }
        const client = pilot.session.client;
        expect(client.state).toBe(NetworkClientState.Connected);
        const settledMargins = margins.filter(sample => sample.serverTick > SETTLE_TICKS).map(sample => sample.marginTicks);
        expect(Math.min(...settledMargins) >= TARGET_INPUT_MARGIN_TICKS - INPUT_MARGIN_DEADBAND_TICKS).toBe(true);
        expect(Math.max(...settledMargins) <= TARGET_INPUT_MARGIN_TICKS + INPUT_MARGIN_DEADBAND_TICKS).toBe(true);
        expect(rig.rig.server.server.lateInputCount).toBe(lateAtSettle);
        expect(Math.min(...leads) > TARGET_INPUT_MARGIN_TICKS).toBe(true);
        expect(Math.max(...leads) - Math.min(...leads) <= MAX_SETTLED_LEAD_SPREAD_TICKS).toBe(true);

        const serverInputs = serverLog.logOf(client.connectionId);
        let sentCount = 0;
        for (let tick = SETTLE_TICKS + 1; tick <= END_TICK; tick++) {
            const sent = pilot.sentLog.sent.get(tick);
            if (sent !== undefined) sentCount++;
            expect(serverInputs.get(tick)).toEqual(sent ?? serverInputs.get(tick - 1));
        }
        expect(sentCount >= MIN_SENT_FRACTION * (END_TICK - SETTLE_TICKS)).toBe(true);
        const applied = [...serverInputs.values()];
        expect(applied.some(input => input.right && input.fire)).toBe(true);
        expect(applied.some(input => input.left && !input.right)).toBe(true);
        expect(applied.some(input => input.throttle === THROTTLE_STEPS / ACTION_VALUE_STEPS)).toBe(true);
        expect(applied.some(input => input.firing) && applied.some(input => !input.firing)).toBe(true);
        expect(applied.every(input => input.angle === quantizedAngle(input.angle) && input.label === NO_LABEL)).toBe(true);
        expect(pilot.sentLog.labels.every(label => label === CLIENT_LABEL)).toBe(true);

        const clientStats = pilot.session.world.resources.get(NetworkStats);
        const serverStats = rig.serverWorld.resources.get(NetworkStats);
        expect(Math.abs(clientStats.inputMarginTicks - TARGET_INPUT_MARGIN_TICKS) <= INPUT_MARGIN_DEADBAND_TICKS).toBe(true);
        expect(Math.abs(serverStats.inputMarginTicks - TARGET_INPUT_MARGIN_TICKS) <= INPUT_MARGIN_DEADBAND_TICKS).toBe(true);
    });

    test("two clients' inputs reach their own pilots only, and each client recognises its own ghost by GhostOwner", () => {
        const rig = new InputCommandRig(LATENT_CONDITIONS);
        const serverLog = serverLogOf(rig);
        const first = addPilot(rig);
        const second = addPilot(rig);
        rig.run(SETTLE_TICKS);
        pressKey(first.session.world, Key.D);
        pressKey(second.session.world, Key.A);
        rig.run(TWO_CLIENT_HOLD_TICKS);
        const firstId = first.session.client.connectionId, secondId = second.session.client.connectionId;
        expect(firstId).not.toBe(secondId);
        for (const pilot of [first, second]) {
            const owners = ownedGhostsIn(pilot.session.world).map(ghost => ghost.ownerId).sort((a, b) => a - b);
            expect(owners).toEqual([firstId, secondId]);
            expect(localGhostOwnerOf(pilot.session.world)).toBe(pilot.session.client.connectionId);
        }
        const firstApplied = [...serverLog.logOf(firstId).values()], secondApplied = [...serverLog.logOf(secondId).values()];
        expect(firstApplied.some(input => input.right)).toBe(true);
        expect(firstApplied.some(input => input.left)).toBe(false);
        expect(secondApplied.some(input => input.left)).toBe(true);
        expect(secondApplied.some(input => input.right)).toBe(false);
        expect(heldOf(firstApplied[firstApplied.length - 1])).toEqual({right: true, left: false, fire: false});
        expect(heldOf(secondApplied[secondApplied.length - 1])).toEqual({right: false, left: true, fire: false});
        const othersInFirstWorld = ownedGhostsIn(first.session.world).find(ghost => ghost.ownerId === secondId)!;
        const othersInput = first.session.world.entityManager.getComponent<ActionInput>(othersInFirstWorld.entity, ActionInput)!;
        expect(othersInput.held.every(held => held !== ACTION_HELD)).toBe(true);
    });

    test("a client that owns no input-command entity keeps a predicted tick but sends nothing", () => {
        const rig = new ReplicationRig(LATENT_CONDITIONS);
        const session = rig.addClient();
        rig.run(IDLE_CLIENT_TICKS);
        expect(session.world.resources.get(ClientInputCommands).hasPredictedTick).toBe(true);
        expect(rig.server.server.connections[0].inputs.receivedInputCount).toBe(NO_INPUTS);
    });
});

describe("the server's input buffer", () => {
    function joinedRawClient(): {rig: InputCommandRig, serverLog: ServerInputLog, raw: RawInputClient, ghostId: number} {
        const rig = new InputCommandRig();
        const serverLog = serverLogOf(rig);
        const raw = new RawInputClient(rig);
        raw.run(JOIN_TICKS);
        expect(raw.connectionId).not.toBe(NO_GHOST_OWNER);
        raw.run(PILOT_READY_TICKS);
        return {rig, serverLog, raw, ghostId: ghostIdOwnedBy(rig.serverWorld, raw.connectionId)};
    }

    test("a tick without a command repeats the last applied input, and a later command replaces it", () => {
        const {rig, serverLog, raw, ghostId} = joinedRawClient();
        const start = rig.serverTick;
        raw.sendHeld(start + 1, ghostId, {right: true});
        raw.sendHeld(start + 2, ghostId, {right: true, fire: true});
        raw.sendHeld(start + 5, ghostId, {left: true});
        raw.run(5);
        const log = serverLog.logOf(raw.connectionId);
        const held = [1, 2, 3, 4, 5].map(offset => heldOf(log.get(start + offset)));
        expect(held).toEqual([
            {right: true, left: false, fire: false},
            {right: true, left: false, fire: true},
            {right: true, left: false, fire: true},
            {right: true, left: false, fire: true},
            {right: false, left: true, fire: false},
        ]);
        expect(rig.rig.server.server.connections[0].inputs.appliedInputTick).toBe(start + 5);
    });

    test("a command for a tick already simulated is dropped and counted late; one beyond the buffer is dropped and counted early", () => {
        const {rig, serverLog, raw, ghostId} = joinedRawClient();
        const start = rig.serverTick;
        raw.sendHeld(start + 1, ghostId, {fire: true});
        raw.run(1);
        raw.sendHeld(start + 1, ghostId, {left: true});
        raw.sendHeld(start + 1 + FAR_AHEAD_TICKS, ghostId, {right: true});
        raw.run(1);
        const log = serverLog.logOf(raw.connectionId);
        expect(heldOf(log.get(start + 2))).toEqual({right: false, left: false, fire: true});
        const stats = rig.serverWorld.resources.get(NetworkStats);
        expect([stats.lateInputCount, stats.earlyInputCount]).toEqual([ONE_INPUT, ONE_INPUT]);
        const inputs = rig.rig.server.server.connections[0].inputs;
        expect([inputs.lateInputCount, inputs.earlyInputCount, inputs.lastMarginTicks]).toEqual([ONE_INPUT, ONE_INPUT, FAR_AHEAD_TICKS - 1]);
    });

    test("a malformed InputCommands closes the link with MalformedMessage", () => {
        const {rig, raw} = joinedRawClient();
        const connection = rig.rig.server.server.connections[0];
        raw.sendBody(new Uint8Array(MALFORMED_TICK_ZERO_BODY));
        raw.run(1);
        expect(connection.link.closeReason).toBe(NetworkCloseReason.MalformedMessage);
        expect(connection.link.closeDetail).toBe("a 1-byte InputCommands names input tick 0, before the first tick 1");
        expect(rig.rig.server.server.connectionCount).toBe(0);
        raw.run(1);
        expect(raw.link.state).toBe(NetworkLinkState.Closed);
    });

    test("a client whose InputMap names other actions is rejected with InputCommandMismatch", () => {
        const rig = new InputCommandRig();
        const session = rig.rig.addClient();
        session.world.resources.insert(inputMapOf({left: {keys: [Key.A]}, right: {keys: [Key.D]}}));
        rig.run(HANDSHAKE_TICKS);
        expect(session.client.state).toBe(NetworkClientState.Disconnected);
        expect(session.client.rejectReason).toBe(NetworkRejectReason.InputCommandMismatch);
        expect(session.client.closeDetail.startsWith("the client's input commands hash to ")).toBe(true);
    });
});
