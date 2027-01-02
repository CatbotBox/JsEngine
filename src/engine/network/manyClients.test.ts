import {describe, expect, test} from "../testing/harness";
import {NULL_ENTITY} from "../core";
import type {Entity} from "../core";
import {AuditedClient, serverTruthOf} from "../testing/auditedSnapshots";
import type {ServerTruth} from "../testing/auditedSnapshots";
import {consoleMessagesDuring} from "../testing/consoleCapture";
import {Dice} from "../testing/dice";
import {Beacon, Purse, PurseThing, replicationRegistry} from "../testing/replicationComponents";
import {DRONE_PREFAB_PATH, PILOT_PREFAB_PATH, ROCK_PREFAB_PATH, SHIP_PREFAB_PATH} from "../testing/replicationPrefabs";
import {ReplicationRig, spawnPrefab} from "../testing/replicationRig";
import {SecretAudit} from "../testing/secretAudit";
import {serverGhostsOf} from "../testing/snapshotProbe";
import {LocalPosition} from "../translation/localPosition";
import {LocalToWorld} from "../translation/localToWorld";
import {LocalToWorldSystem} from "../translation/localToWorldSystem";
import {Ghost} from "./ghost";
import {GhostOwner, NO_GHOST_OWNER} from "./ghostOwner";
import {relevancyExitRadiusOf} from "./ghostRelevancy";
import {DEFAULT_NETWORK_LINK_SETTINGS} from "./networkLink";
import {NetworkSettings, NO_SNAPSHOT_BUDGET_BYTES} from "./networkSettings";
import {NetworkViewpoint} from "./networkViewpoint";
import {PrivateViewers} from "./privateViewers";
import {replicationLayoutOf} from "./replicationLayout";

const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 101];
const TICKS = 600;
const SETTLE_TICKS = 240;
const MOST_CLIENTS = 6;
const FIRST_CLIENTS = 3;
const FIRST_GHOSTS = 25;
const MOST_GHOSTS = 60;
const RADIUS_UNITS = 10;
const OTHER_RADIUS_UNITS = 3.3;
const TIGHT_BUDGET_BYTES = 60;
const ROOMY_BUDGET_BYTES = 250;
const TINY_MESSAGE_BYTES = 20;
const TINY_MESSAGES_CHANCE = 0.03;
const LIMIT_PROBLEMS: readonly string[] = ["GhostSendSystem: "];
const WORLD_UNITS = 40;
const FAR_UNITS = 1_000_000;
const STEPS_PER_UNIT = 32;
const LARGEST_STEP_UNITS = 2;
const NO_CHANGE_CHANCE = 0.2;
const MOST_CHANGES_PER_TICK = 5;
const TEST_TIMEOUT_MS = 60_000;
const PREFABS: readonly string[] = [DRONE_PREFAB_PATH, ROCK_PREFAB_PATH, PILOT_PREFAB_PATH, SHIP_PREFAB_PATH];
const LOSSY_CONDITIONS = {oneWayLatencyMs: 60, jitterMs: 40, lossFraction: 0.1, retransmitDelayMs: 200};
const AXES = ["x", "y", "z"] as const;

interface HandedPayload {
    readonly connectionId: number;
    readonly payload: Uint8Array;
    readonly copy: Uint8Array;
}

class RandomMatch {
    public readonly clients: AuditedClient[] = [];
    public readonly everyClient: AuditedClient[] = [];
    public readonly handed: HandedPayload[] = [];
    public readonly secrets: SecretAudit;
    public actions = 0;
    private readonly dice: Dice;
    private readonly rig: ReplicationRig;
    private readonly layout;
    private readonly linkSettings = {...DEFAULT_NETWORK_LINK_SETTINGS};
    private readonly ghosts = new Set<Entity>();
    private readonly viewpoints: Entity[] = [];
    private readonly truths = new Map<number, ServerTruth>();
    private readonly watchedConnections = new Set<number>();

    public constructor(seed: number) {
        this.dice = new Dice(seed);
        const quantizeStep = this.dice.chance(0.5) ? 1 / STEPS_PER_UNIT : 0;
        this.rig = new ReplicationRig(seed % 3 === 0 ? undefined : LOSSY_CONDITIONS, this.linkSettings, quantizeStep);
        this.layout = replicationLayoutOf(replicationRegistry(), quantizeStep);
        this.secrets = new SecretAudit(this.rig, this.layout);
        this.rig.server.world.getOrCreateSystem(LocalToWorldSystem);
        this.settings.relevancyRadiusUnits = seed % 4 === 0 ? 0 : RADIUS_UNITS;
        this.settings.snapshotBudgetBytes = seed % 2 === 0 ? TIGHT_BUDGET_BYTES : 0;
        for (let i = 0; i < FIRST_GHOSTS; i++) this.spawn();
        for (let i = 0; i < FIRST_CLIENTS; i++) this.join();
    }

    public get staleGhosts(): number {
        return this.everyClient.reduce((sum, client) => sum + client.staleGhosts, 0);
    }

    public run(ticks: number, act: () => void): void {
        for (let i = 0; i < ticks; i++) {
            act();
            this.tick();
        }
    }

    public readonly act = (): void => {
        this.linkSettings.maxMessageBytes = this.dice.chance(TINY_MESSAGES_CHANCE) ? TINY_MESSAGE_BYTES : DEFAULT_NETWORK_LINK_SETTINGS.maxMessageBytes;
        if (this.dice.chance(NO_CHANGE_CHANCE)) return;
        for (let left = this.dice.upTo(MOST_CHANGES_PER_TICK); left > 0; left--) {
            this.actions++;
            this.dice.pick(this.choices)();
        }
    };

    public readonly rest = (): void => {
        this.linkSettings.maxMessageBytes = DEFAULT_NETWORK_LINK_SETTINGS.maxMessageBytes;
        this.settings.snapshotBudgetBytes = NO_SNAPSHOT_BUDGET_BYTES;
    };

    private readonly choices: readonly (() => void)[] = [
        ...new Array<() => void>(8).fill(() => this.stepGhost()),
        ...new Array<() => void>(3).fill(() => this.placeGhost()),
        ...new Array<() => void>(3).fill(() => this.changeBeacon()),
        ...new Array<() => void>(2).fill(() => this.moveViewpoint()),
        () => this.toggleBeacon(),
        () => this.togglePlace(),
        () => this.changeOwner(),
        () => this.toggleOwner(),
        () => this.changeGhost(),
        ...new Array<() => void>(4).fill(() => this.changePurse()),
        () => this.togglePurse(),
        () => this.giveOwnedPurse(),
        ...new Array<() => void>(3).fill(() => this.lookInto()),
        () => this.lookAway(),
        () => this.toggleEnabled(),
        () => this.spawn(),
        () => this.destroy(),
        () => this.watch(),
        () => this.changeSettings(),
        () => this.joinOrLeave(),
    ];

    private get settings(): NetworkSettings {
        return this.rig.server.world.resources.getOrCreate(NetworkSettings);
    }

    private get viewers(): PrivateViewers {
        return this.rig.server.world.resources.getOrCreate(PrivateViewers);
    }

    private get entities() {
        return this.rig.server.world.entityManager;
    }

    private tick(): void {
        const {rig, truths} = this, ghosts = serverGhostsOf(rig), snapshotBefore = ghosts.latestSnapshot, isLimited = this.linkSettings.maxMessageBytes === TINY_MESSAGE_BYTES || this.settings.snapshotBudgetBytes !== NO_SNAPSHOT_BUDGET_BYTES;
        const identified = [...this.ghosts].filter(entity => this.entities.exists(entity));
        const before = serverTruthOf(rig, identified, this.layout, isLimited);
        this.secrets.noteOwners(identified);
        rig.tick();
        for (const {link, id} of rig.server.server.connections) {
            if (this.watchedConnections.has(id)) continue;
            this.watchedConnections.add(id);
            const send = link.send.bind(link);
            link.send = payload => {
                this.handed.push({connectionId: id, payload, copy: payload.slice()});
                this.secrets.audit(id, payload);
                send(payload);
            };
        }
        if (ghosts.latestSnapshot !== snapshotBefore) {
            const after = serverTruthOf(rig, identified, this.layout, isLimited);
            truths.set(rig.server.world.time.tickCount, {...after, ghosts: new Map([...after.ghosts].filter(([id]) => before.ghosts.has(id)))});
        }
        for (const client of this.clients) client.pump();
    }

    private ghost(): Entity | undefined {
        const existing = [...this.ghosts].filter(entity => this.entities.exists(entity));
        return existing.length === 0 ? undefined : this.dice.pick(existing);
    }

    private coordinate(): number {
        return this.dice.signedUpTo(WORLD_UNITS * STEPS_PER_UNIT) / STEPS_PER_UNIT;
    }

    private spawn(): void {
        if (this.ghosts.size >= MOST_GHOSTS) return;
        const spawned = spawnPrefab(this.rig.server.world, this.dice.pick(PREFABS)), position = spawned.rootComponent(LocalPosition);
        for (const axis of AXES) position[axis] = this.coordinate();
        this.ghosts.add(spawned.root);
    }

    private destroy(): void {
        const entity = this.ghost();
        if (entity === undefined) return;
        this.ghosts.delete(entity);
        this.entities.destroyEntity(entity);
    }

    private stepGhost(): void {
        const entity = this.ghost();
        if (entity === undefined) return;
        this.changePosition(entity, this.dice.pick(AXES), value => value + this.dice.signedUpTo(LARGEST_STEP_UNITS * STEPS_PER_UNIT) / STEPS_PER_UNIT);
    }

    private placeGhost(): void {
        const entity = this.ghost(), viewpoint = this.viewpoints.length === 0 ? undefined : this.entities.getComponent<LocalPosition>(this.dice.pick(this.viewpoints), LocalPosition);
        if (entity === undefined) return;
        if (viewpoint === undefined || this.dice.chance(0.4)) {
            for (const axis of AXES) this.changePosition(entity, axis, () => this.coordinate());
            return;
        }
        const radius = this.settings.relevancyRadiusUnits || RADIUS_UNITS, edge = this.dice.pick([radius, relevancyExitRadiusOf(radius), 2 * relevancyExitRadiusOf(radius), 0, FAR_UNITS]);
        const offset = this.dice.pick([-edge, edge, Math.fround(edge) * (1 + Number.EPSILON * 2 ** 29), Math.fround(edge) * (1 - Number.EPSILON * 2 ** 29)]), moved = this.dice.pick(AXES);
        for (const axis of AXES) this.changePosition(entity, axis, () => viewpoint[axis] + (axis === moved ? offset : 0));
    }

    private changePosition(entity: Entity, axis: typeof AXES[number], changed: (value: number) => number): void {
        const position = this.entities.getComponent<LocalPosition>(entity, LocalPosition)!;
        position[axis] = changed(position[axis]);
    }

    private changeBeacon(): void {
        const entity = this.ghost(), beacon = entity === undefined ? undefined : this.entities.getComponent<Beacon>(entity, Beacon);
        if (beacon !== undefined) beacon.level = this.dice.signedUpTo(1000);
    }

    private toggleBeacon(): void {
        const entity = this.ghost();
        if (entity === undefined) return;
        if (this.entities.hasComponent(entity, Beacon)) this.entities.removeComponent(entity, Beacon);
        else this.entities.addComponent(entity, new Beacon());
    }

    private changePurse(): void {
        const withPurse = [...this.ghosts].filter(entity => this.entities.exists(entity) && this.entities.hasComponent(entity, Purse)), purse = withPurse.length === 0 ? undefined : this.entities.getComponent<Purse>(this.dice.pick(withPurse), Purse);
        if (purse === undefined) return;
        const thing = (): PurseThing => Object.assign(new PurseThing(), {name: this.secrets.newSecret(), count: this.dice.below(100)});
        const kind = this.dice.below(6);
        if (kind === 0) purse.coins = this.dice.signedUpTo(1000);
        if (kind === 1) purse.note = this.secrets.newSecret();
        if (kind === 2) purse.things = Array.from({length: this.dice.below(6)}, thing);
        if (kind === 3) purse.things.push(thing());
        if (kind === 4) purse.things.splice(this.dice.below(3), 1);
        if (kind === 5 && purse.things.length > 0) this.dice.pick(purse.things).count++;
    }

    private giveOwnedPurse(): void {
        const entity = this.ghost();
        if (entity === undefined) return;
        if (!this.entities.hasComponent(entity, GhostOwner)) this.entities.addComponent(entity, new GhostOwner(this.randomOwner()));
        if (!this.entities.hasComponent(entity, Purse)) this.entities.addComponent(entity, Object.assign(new Purse(), {note: this.secrets.newSecret()}));
    }

    private lookInto(): void {
        const withPurse = [...this.ghosts].filter(entity => this.entities.exists(entity) && this.entities.hasComponent(entity, Purse)), {connections} = this.rig.server.server;
        if (withPurse.length > 0 && connections.length > 0) this.viewers.show(this.dice.pick(connections), this.dice.pick(withPurse), Purse);
    }

    private lookAway(): void {
        const looking = this.rig.server.server.connections.flatMap(connection => this.viewers.viewsOf(connection).map(({entity}) => ({connection, entity})));
        if (looking.length === 0) return;
        const {connection, entity} = this.dice.pick(looking);
        this.viewers.hide(connection, entity, Purse);
        if (this.dice.chance(0.3)) this.viewers.show(connection, entity, Purse);
    }

    private togglePurse(): void {
        const entity = this.ghost();
        if (entity === undefined) return;
        if (this.entities.hasComponent(entity, Purse)) this.entities.removeComponent(entity, Purse);
        else this.entities.addComponent(entity, Object.assign(new Purse(), {note: this.secrets.newSecret()}));
    }

    private togglePlace(): void {
        const entity = this.ghost();
        if (entity === undefined) return;
        if (this.entities.hasComponent(entity, LocalToWorld)) this.entities.removeComponent(entity, LocalToWorld);
        else this.entities.addComponent(entity, new LocalToWorld());
    }

    private randomOwner(): number {
        return this.dice.pick([NO_GHOST_OWNER, ...this.rig.server.server.connections.map(connection => connection.id)]);
    }

    private changeOwner(): void {
        const entity = this.ghost(), owner = entity === undefined ? undefined : this.entities.getComponent<GhostOwner>(entity, GhostOwner);
        if (owner !== undefined) owner.connectionId = this.randomOwner();
    }

    private toggleOwner(): void {
        const entity = this.ghost();
        if (entity === undefined) return;
        if (this.entities.hasComponent(entity, GhostOwner)) this.entities.removeComponent(entity, GhostOwner);
        else this.entities.addComponent(entity, new GhostOwner(this.randomOwner()));
    }

    private changeGhost(): void {
        const entity = this.ghost(), ghost = entity === undefined ? undefined : this.entities.getComponent<Ghost>(entity, Ghost);
        if (ghost === undefined) return;
        ghost.alwaysRelevant = this.dice.chance(0.2);
        ghost.importance = this.dice.pick([0, 1, 5]);
    }

    private toggleEnabled(): void {
        const entity = this.ghost();
        if (entity !== undefined) this.entities.setEnabledState(entity, this.dice.chance(0.5));
    }

    private moveViewpoint(): void {
        if (this.viewpoints.length === 0) return;
        const viewpoint = this.dice.pick(this.viewpoints), goesFar = this.dice.chance(0.2);
        for (const axis of AXES) this.changePosition(viewpoint, axis, value => goesFar ? this.coordinate() : value + this.dice.signedUpTo(STEPS_PER_UNIT) / STEPS_PER_UNIT);
    }

    private watch(): void {
        const {connections} = this.rig.server.server;
        if (connections.length === 0) return;
        const connection = this.dice.pick(connections).entity, known = this.entities.getComponent<NetworkViewpoint>(connection, NetworkViewpoint);
        if (!this.entities.exists(connection)) return;
        if (this.viewpoints.length < MOST_CLIENTS) this.viewpoints.push(this.entities.createEntity("Viewpoint", [new LocalPosition(this.coordinate(), this.coordinate(), this.coordinate()), new LocalToWorld()]));
        const watched = this.dice.chance(0.1) ? NULL_ENTITY : this.dice.chance(0.2) ? this.ghost() ?? NULL_ENTITY : this.dice.pick(this.viewpoints);
        if (known === undefined) this.entities.addComponent(connection, new NetworkViewpoint(watched));
        else known.entity = watched;
    }

    private changeSettings(): void {
        if (this.dice.chance(0.5)) return;
        this.settings.relevancyRadiusUnits = this.dice.pick([0, RADIUS_UNITS, RADIUS_UNITS, OTHER_RADIUS_UNITS]);
        this.settings.snapshotBudgetBytes = this.dice.pick([0, TIGHT_BUDGET_BYTES, ROOMY_BUDGET_BYTES]);
    }

    private joinOrLeave(): void {
        if (this.clients.length < MOST_CLIENTS && this.dice.chance(0.6)) {
            this.join();
            return;
        }
        if (this.clients.length > 1) this.clients.splice(this.dice.below(this.clients.length), 1)[0].leave();
    }

    private join(): void {
        const client = new AuditedClient(this.rig, this.layout, tick => this.truths.get(tick)!);
        this.clients.push(client);
        this.everyClient.push(client);
    }
}

function sumOf(clients: readonly AuditedClient[], count: (client: AuditedClient) => number): number {
    return clients.reduce((sum, client) => sum + count(client), 0);
}

describe("snapshots to many clients", () => {
    let joinedFromParts = 0;
    for (const seed of SEEDS) {
        test(`seed ${seed}: after every snapshot each client has what the server has of all it may see, nothing else, in the bytes of an encoding for it alone`, () => {
            const match = new RandomMatch(seed);
            const errors = consoleMessagesDuring("error", () => match.run(TICKS, match.act));
            const staleWhilePlaying = match.staleGhosts;
            match.run(SETTLE_TICKS, match.rest);
            const staleAtEnd = match.staleGhosts;
            match.run(SETTLE_TICKS, match.rest);
            expect(errors.filter(error => !LIMIT_PROBLEMS.some(problem => error.startsWith(problem)))).toEqual([]);
            expect(match.staleGhosts).toBe(staleAtEnd);
            expect(match.clients.some(client => client.isClosed)).toBe(false);
            expect(sumOf(match.everyClient, client => client.audits)).toBeGreaterThan(TICKS / 3);
            expect(sumOf(match.everyClient, client => client.auditedDeltas)).toBeGreaterThan(TICKS / 3);
            expect(sumOf(match.everyClient, client => client.auditedFullStates)).toBeGreaterThan(FIRST_GHOSTS);
            if (seed % 2 === 0) expect(staleWhilePlaying).toBeGreaterThan(0);
            expect(match.handed.length).toBeGreaterThan(TICKS / 3);
            expect(match.secrets.leaksIn(match.handed)).toEqual([]);
            expect(match.secrets.differencesAtRest()).toEqual([]);
            expect(match.secrets.audited).toBeGreaterThan(20);
            joinedFromParts += match.secrets.joined;
            expect(match.handed.every(({payload, copy}) => Buffer.compare(payload, copy) === 0)).toBe(true);
        }, TEST_TIMEOUT_MS);
    }

    test("some private state of those matches came in several parts", () => {
        expect(joinedFromParts).toBeGreaterThan(SEEDS.length);
    });
});
