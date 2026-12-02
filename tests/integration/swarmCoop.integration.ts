import {App, commandBufferOf, createSystems, EntityQuery, NetworkRoles} from "../../src/engine/core";
import type {DebugWorld, World} from "../../src/engine/core";
import {Input, Key, NO_MODIFIERS} from "../../src/engine/input";
import {
    GhostOwner,
    InterpolatedGhost,
    NETWORK_SYSTEMS,
    NetworkClient,
    NetworkClientState,
    networkLinkSettingsOf,
    NetworkServer,
    NetworkSettings,
    NetworkStats,
    formatNetworkStats,
    PredictedGhost,
} from "../../src/engine/network";
import {PrefabSpawner, SceneLoader} from "../../src/engine/scene";
import type {PrefabAsset, SchemaEntry} from "../../src/engine/scene";
import {LocalPosition} from "../../src/engine/translation";
import {consoleOverride} from "../../src/engine/debugging";
import {originalConsole} from "../../src/engine/debugging/originalConsole";
import {MemoryNetwork, memoryNetworkUrl} from "../../src/engine/testing/memoryNetwork";
import type {MemoryNetworkConditions} from "../../src/engine/testing/memoryNetwork";
import {MemoryPlatform, MemoryTerminal} from "../../src/engine/testing/memoryPlatform";
import {AnsiCellPresenter, nodePlatform} from "../../src/hosts/terminal";
import {backendTypeNames} from "../../src/toolchain/generate/reachability";
import {TerminalScreen} from "../support/terminalScreen";
import {startCellsDemo, SWARM_PROJECT} from "../support/demoProjects";
import {seededSwarmFiles} from "../support/demoFrameHashLaunch";
import {pendingWorkSettled} from "../support/demoFrameHashScripts";
import {BombShockwave, Boss, BossPhase, Enemy, EnemyShot, ExplosionChain, NETWORK_POSITION_STEP_UNITS, Ship, Spitter} from "../../demo/swarm/scripts/components";
import {BossKind, SwarmConfig, SwarmPhase, SwarmState} from "../../demo/swarm/generated/config";
import {picksOf, shipLoadoutOf} from "../../demo/swarm/scripts/augments";
import {bossBarText} from "../../demo/swarm/scripts/hud";
import type {Rgb} from "../../src/engine/scene";

const SEED = 20261113;
const NETWORK_SEED = 20261201;
const TICKS_PER_SECOND = 60;
const TICK_MS = 1000 / TICKS_PER_SECOND;
const ANY_FREE_PORT = 0;
const TERMINAL_SIZE = {columns: 120, rows: 40};
const CONDITIONS: MemoryNetworkConditions = {oneWayLatencyMs: 40, jitterMs: 8, lossFraction: 0, retransmitDelayMs: 0};
const MAX_JOIN_TICKS = 3 * TICKS_PER_SECOND;
const MAX_WAIT_TICKS = 60 * TICKS_PER_SECOND;
const SETTLE_TICKS = TICKS_PER_SECOND;
const MOVE_TICKS = 30;
const FIRST_PLAYER = 1;
const SECOND_PLAYER = 2;
const ONE_SHIP = 1;
const TWO_SHIPS = 2;
const LAST_LIFE = 1;
const SAFE_LIVES = 99;
const FIRST_CHOICE = 0;
const ONE_PICK = 1;
const NO_MAGAZINE = 0;
const NO_COMBO = 0;
const HELD_INTERMISSION_MS = 600000;
const FAR_SHOT_X_UNITS = -35;
const FAR_SHOT_Y_UNITS = -20;
const OCTANTS = 8;
const OCTANT_RAD = Math.PI / 4;
const ALIGN_TOLERANCE_UNITS = 1;
const NO_KEYS: readonly Key[] = [];
const FIRE_KEYS_BY_OCTANT: readonly (readonly Key[])[] = [
    [Key.Right], [Key.Right, Key.Down], [Key.Down], [Key.Left, Key.Down],
    [Key.Left], [Key.Left, Key.Up], [Key.Up], [Key.Right, Key.Up],
];
const MOVE_KEYS_BY_OCTANT: readonly (readonly Key[])[] = [
    [Key.D], [Key.D, Key.S], [Key.S], [Key.A, Key.S],
    [Key.A], [Key.A, Key.W], [Key.W], [Key.D, Key.W],
];
const LINE_BREAK = "\n";
const GAMEPLAY_SCENE = "scenes/main.scene.json";
const NETWORK_STATS_PREFIX = "RTT ";
const SERVER_HOST_SCHEMAS: readonly SchemaEntry[] = [{kind: "otherBackendTypes", names: backendTypeNames()}];
const NETWORK_WARNINGS = ["GhostReceiveSystem", "GhostSendSystem", "NetworkClientSystem", "NetworkClient:"];
const ONE_BOMB = 1;
const ONE_WAVE = 1;
const BOMB_TEST_OFFSET_UNITS = 8;
const BAR_NAME_PREFIX = "] ";

function log(message: string): void {
    process.stdout.write(message + "\n");
}

let failures = 0;
function expect(condition: boolean, label: string): void {
    if (condition) log(`ok   ${label}`);
    else {
        failures++;
        log(`FAIL ${label}`);
    }
}

const errors: string[] = [];
const warnings: string[] = [];
const recorder: Console = Object.create(originalConsole);
recorder.error = (...data: unknown[]) => errors.push(data.map(String).join(" "));
recorder.warn = (...data: unknown[]) => {
    const text = data.map(String).join(" ");
    if (NETWORK_WARNINGS.some(prefix => text.includes(prefix))) warnings.push(text);
};
consoleOverride.addConsoleEventListener(recorder);

function octantOf(dx: number, dy: number): number {
    return ((Math.round(Math.atan2(dy, dx) / OCTANT_RAD) % OCTANTS) + OCTANTS) % OCTANTS;
}

interface ShipView {
    readonly owner: number;
    readonly x: number;
    readonly y: number;
    readonly hitsTaken: number;
    readonly predicted: boolean;
    readonly interpolated: boolean;
    readonly name: string | undefined;
}

function shipsIn(world: World): ShipView[] {
    const ships: ShipView[] = [];
    const query = new EntityQuery(world, [Ship, GhostOwner, LocalPosition]);
    query.stream({read: {ship: Ship, owner: GhostOwner, position: LocalPosition}, optional: {predicted: PredictedGhost, interpolated: InterpolatedGhost}}, {includeEntity: true})
        .forEach(({entity, ship, owner, position, predicted, interpolated}) => ships.push({
            owner: owner.connectionId,
            x: position.x,
            y: position.y,
            hitsTaken: ship.hitsTaken,
            predicted: predicted !== undefined,
            interpolated: interpolated !== undefined,
            name: world.entityManager.nameOf(entity),
        }));
    query.dispose();
    return ships.sort((a, b) => a.owner - b.owner);
}

function shipOf(world: World, owner: number): ShipView | undefined {
    return shipsIn(world).find(ship => ship.owner === owner);
}

interface EnemyView {
    readonly x: number;
    readonly y: number;
}

function liveEnemiesIn(world: World): EnemyView[] {
    const enemies: EnemyView[] = [];
    const query = new EntityQuery(world, [Enemy, LocalPosition]);
    query.stream({read: {enemy: Enemy, position: LocalPosition}}).forEach(({enemy, position}) => {
        if (enemy.hitPoints > 0) enemies.push({x: position.x, y: position.y});
    });
    query.dispose();
    return enemies;
}

function clearServerWave(world: World, state: SwarmState): void {
    const enemies = new EntityQuery(world, [Enemy]);
    const buffer = commandBufferOf(world);
    enemies.stream({read: {enemy: Enemy}}, {includeEntity: true}).forEach(({entity}) => buffer.destroyEntity(entity));
    enemies.dispose();
    state.waveEnemiesSpawned = state.waveEnemyTarget;
}

function enemyShotsIn(world: World): number {
    const query = new EntityQuery(world, [EnemyShot]);
    const count = query.enabledEntityCount();
    query.dispose();
    return count;
}

function everyShipVulnerable(world: World): boolean {
    let vulnerable = true;
    const query = new EntityQuery(world, [Ship]);
    query.stream({read: {ship: Ship}}).forEach(({ship}) => {
        if (ship.invulnerableRemainingMs > 0) vulnerable = false;
    });
    query.dispose();
    return vulnerable;
}

function enemyShotPrefabOf(world: World): PrefabAsset {
    const spawner = world.resources.get(PrefabSpawner);
    for (const enemy of world.resources.get(SwarmConfig).waves.enemies) {
        if (enemy.prefab === undefined) continue;
        const projectile = spawner.templateOf(enemy.prefab).rootComponentDefaults(Spitter)?.projectile;
        if (projectile !== undefined) return projectile;
    }
    throw new Error("SwarmConfig lists no spitter with a projectile");
}

function spawnOnServer(world: World, prefab: PrefabAsset, x: number, y: number): void {
    const position = world.resources.get(PrefabSpawner).spawn(commandBufferOf(world), prefab).rootComponent(LocalPosition);
    position.x = x;
    position.y = y;
}

function shipMagazinesIn(world: World): number[] {
    const magazines: number[] = [];
    const query = new EntityQuery(world, [Ship]);
    query.stream({read: {ship: Ship}}).forEach(({ship}) => magazines.push(ship.magazineShots));
    query.dispose();
    return magazines;
}

function shockwavesIn(world: World): number {
    const query = new EntityQuery(world, [BombShockwave]);
    const count = query.enabledEntityCount();
    query.dispose();
    return count;
}

function explosionChainsIn(world: World): number {
    const query = new EntityQuery(world, [ExplosionChain]);
    const count = query.enabledEntityCount();
    query.dispose();
    return count;
}

interface BossView {
    readonly kind: BossKind;
    readonly phase: BossPhase;
    readonly hitPoints: number;
    readonly maxHitPoints: number;
    readonly woundedTint: Rgb;
}

function liveBossesIn(world: World): BossView[] {
    const bosses: BossView[] = [];
    const query = new EntityQuery(world, [Boss, Enemy]);
    query.stream({read: {boss: Boss, enemy: Enemy}}).forEach(({boss, enemy}) => {
        if (enemy.hitPoints > 0) bosses.push({kind: boss.kind, phase: boss.phase, hitPoints: enemy.hitPoints, maxHitPoints: boss.maxHitPoints, woundedTint: enemy.woundedTint});
    });
    query.dispose();
    return bosses;
}

function setServerBossHitPoints(world: World, hitPoints: number): void {
    const query = new EntityQuery(world, [Boss, Enemy]);
    query.stream({write: {enemy: Enemy}}).forEach(({enemy}) => {
        enemy.hitPoints = hitPoints;
    });
    query.dispose();
}

function moveServerBoss(world: World, x: number, y: number): void {
    const query = new EntityQuery(world, [Boss, LocalPosition]);
    query.stream({write: {position: LocalPosition}}).forEach(({position}) => {
        position.x = x;
        position.y = y;
    });
    query.dispose();
}

function showsBossBar(client: CoopClient, config: SwarmConfig, boss: BossView): boolean {
    return client.screen.text().includes(bossBarText(config.hud.bossBar, boss.hitPoints, boss.maxHitPoints, config.bosses.hiveQueen.stats.name));
}

function seesServerBoss(client: CoopClient, config: SwarmConfig, serverBoss: BossView | undefined): boolean {
    const clientBoss = liveBossesIn(client.world)[0];
    return serverBoss !== undefined && clientBoss !== undefined && clientBoss.kind === serverBoss.kind && clientBoss.phase === serverBoss.phase
        && clientBoss.hitPoints === serverBoss.hitPoints && clientBoss.maxHitPoints === serverBoss.maxHitPoints && showsBossBar(client, config, serverBoss);
}

async function checkCoopBoss(session: CoopSession, config: SwarmConfig, bomber: CoopClient): Promise<void> {
    const server = session.server, stats = config.bosses.hiveQueen.stats, bossWave = config.bosses.everyWaves;
    server.state.lives = SAFE_LIVES;
    server.state.wave = bossWave;
    server.state.intermissionRemainingMs = TICK_MS;
    const bossShown = await session.runUntil(() => session.clients.every(client => seesServerBoss(client, config, liveBossesIn(server.world)[0])));
    const serverBoss = liveBossesIn(server.world)[0];
    expect(bossShown && serverBoss?.kind === BossKind.HiveQueen,
        `the server's wave ${bossWave} ${stats.name} reaches both players as a ghost, with its HP bar on their HUDs`);
    if (serverBoss === undefined) return;

    setServerBossHitPoints(server.world, Math.floor(serverBoss.maxHitPoints * stats.phaseTwoHitPointFraction));
    const phaseShown = await session.runUntil(() => liveBossesIn(server.world)[0]?.phase === BossPhase.Second
        && session.clients.every(client => seesServerBoss(client, config, liveBossesIn(server.world)[0]) && liveBossesIn(client.world)[0]?.woundedTint === stats.phaseTwoTint));
    expect(phaseShown, `the ${stats.name}'s phase two, tint and shorter HP bar reach both players`);

    const target = shipOf(server.world, bomber.owner)!;
    server.state.bombs = ONE_BOMB;
    setServerBossHitPoints(server.world, config.bosses.bombDamage);
    moveServerBoss(server.world, target.x + BOMB_TEST_OFFSET_UNITS, target.y);
    bomber.tap(Key.Space);
    const chained = new Set<CoopClient>();
    const defeated = await session.runUntil(() => {
        for (const client of session.clients) if (explosionChainsIn(client.world) > 0) chained.add(client);
        return liveBossesIn(server.world).length === 0 && chained.size === session.clients.length
            && session.clients.every(client => !client.screen.text().includes(BAR_NAME_PREFIX + stats.name));
    });
    expect(defeated, `a bomb that finishes the ${stats.name} plays its explosion chain on both players and clears their HP bars`);

    clearServerWave(server.world, server.state);
    const bonusShown = await session.runUntil(() => server.state.phase === SwarmPhase.Choosing
        && session.clients.every(client => client.state.phase === SwarmPhase.Choosing && client.state.augmentChoices.length === config.augments.choices));
    expect(bonusShown, `clearing the ${stats.name}'s wave offers both players the team's bonus augment pick`);
    bomber.tap(Key.Num1);
    const resumed = await session.runUntil(() => server.state.phase === SwarmPhase.Playing && session.clients.every(client => client.state.phase === SwarmPhase.Playing));
    expect(resumed && server.state.wave === bossWave + ONE_WAVE, `a player's bonus pick resumes the team's game on wave ${server.state.wave}`);
}

class CoopServer {
    public constructor(public readonly world: World, public readonly server: NetworkServer, public readonly url: string) {
    }

    public get state(): SwarmState {
        return this.world.resources.get(SwarmState);
    }
}

class CoopClient {
    public readonly screen = new TerminalScreen(TERMINAL_SIZE.columns, TERMINAL_SIZE.rows);
    private held = new Set<Key>();

    public constructor(public readonly label: string, public readonly world: DebugWorld, public readonly client: NetworkClient, private readonly terminal: MemoryTerminal) {
    }

    public get state(): SwarmState {
        return this.world.resources.get(SwarmState);
    }

    public get input(): Input {
        return this.world.resources.getOrCreate(Input);
    }

    public get owner(): number {
        return this.client.connectionId;
    }

    public afterStep(): void {
        this.screen.write(this.terminal.text());
        this.terminal.clear();
    }

    public hold(keys: readonly Key[]): void {
        const next = new Set(keys);
        for (const key of this.held) if (!next.has(key)) this.input.enqueue({type: "keyUp", key, ...NO_MODIFIERS});
        for (const key of next) if (!this.held.has(key)) this.input.enqueue({type: "keyDown", key, repeat: false, ...NO_MODIFIERS});
        this.held = next;
    }

    public tap(key: Key): void {
        this.input.enqueue({type: "keyDown", key, repeat: false, ...NO_MODIFIERS});
        this.input.enqueue({type: "keyUp", key, ...NO_MODIFIERS});
    }

    public ownShip(): ShipView | undefined {
        return shipOf(this.world, this.owner);
    }

    public aimAtNearestEnemy(): void {
        const ship = this.ownShip();
        let nearest: {dx: number, dy: number, distance: number} | undefined;
        if (ship !== undefined) {
            for (const enemy of liveEnemiesIn(this.world)) {
                const dx = enemy.x - ship.x, dy = enemy.y - ship.y, distance = Math.hypot(dx, dy);
                if (nearest === undefined || distance < nearest.distance) nearest = {dx, dy, distance};
            }
        }
        if (nearest === undefined) {
            this.hold(NO_KEYS);
            return;
        }
        const octant = octantOf(nearest.dx, nearest.dy);
        const directionX = Math.cos(octant * OCTANT_RAD), directionY = Math.sin(octant * OCTANT_RAD);
        const along = nearest.dx * directionX + nearest.dy * directionY;
        const offAxisX = nearest.dx - along * directionX, offAxisY = nearest.dy - along * directionY;
        const keys = [...FIRE_KEYS_BY_OCTANT[octant]];
        if (Math.hypot(offAxisX, offAxisY) > ALIGN_TOLERANCE_UNITS) keys.push(...MOVE_KEYS_BY_OCTANT[octantOf(offAxisX, offAxisY)]);
        this.hold(keys);
    }

    public stats(): NetworkStats {
        return this.world.resources.getOrCreate(NetworkStats);
    }
}

class CoopSession {
    public readonly clients: CoopClient[] = [];

    public constructor(public readonly network: MemoryNetwork, public readonly server: CoopServer) {
    }

    public tick(): void {
        this.network.advance(TICK_MS);
        this.server.world.step(TICK_MS);
        for (const client of this.clients) {
            client.world.step(TICK_MS);
            client.afterStep();
        }
    }

    public async run(ticks: number): Promise<void> {
        for (let tick = 0; tick < ticks; tick++) {
            this.tick();
            await pendingWorkSettled();
        }
    }

    public async runUntil(done: () => boolean, maxTicks: number = MAX_WAIT_TICKS, beforeEachTick: () => void = () => undefined): Promise<boolean> {
        for (let tick = 0; tick < maxTicks; tick++) {
            if (done()) return true;
            beforeEachTick();
            this.tick();
            await pendingWorkSettled();
        }
        return done();
    }
}

function projectPlatform(): MemoryPlatform {
    return new MemoryPlatform({fileSource: seededSwarmFiles(nodePlatform().files, SEED)});
}

async function startServer(network: MemoryNetwork): Promise<CoopServer> {
    const world = new App({platform: projectPlatform()}).createWorld();
    createSystems(world, NETWORK_SYSTEMS, NetworkRoles.Server);
    await SWARM_PROJECT.startProject(world, {directory: SWARM_PROJECT.directory, networkRoles: NetworkRoles.Server, hostSchemas: SERVER_HOST_SCHEMAS});
    const server = world.resources.getOrCreate(NetworkServer);
    const listener = server.listen(network.serverTransport, ANY_FREE_PORT, networkLinkSettingsOf(world), network.now);
    return new CoopServer(world, server, memoryNetworkUrl(listener.port));
}

async function startClient(network: MemoryNetwork, label: string): Promise<CoopClient> {
    const terminal = new MemoryTerminal(TERMINAL_SIZE);
    const world = new App({platform: projectPlatform()}).createDebugWorld();
    const client = world.resources.insert(new NetworkClient(network.clientTransport, network.now));
    await startCellsDemo(world, new AnsiCellPresenter(terminal), SWARM_PROJECT);
    return new CoopClient(label, world, client, terminal);
}

function playsWithOwnPredictedShip(client: CoopClient): boolean {
    return client.client.state === NetworkClientState.Connected && client.ownShip()?.predicted === true
        && client.world.resources.get(SceneLoader).active()?.path === GAMEPLAY_SCENE;
}

function statusLineOf(client: CoopClient): string {
    return client.screen.text().split(LINE_BREAK)[0].trim();
}

function sameScoreEverywhere(session: CoopSession): boolean {
    const score = session.server.state.score;
    return session.clients.every(client => client.state.score === score && client.screen.text().includes(`SCORE ${score} `));
}

async function main(): Promise<void> {
    const network = new MemoryNetwork({seed: NETWORK_SEED, conditions: CONDITIONS});
    const server = await startServer(network);
    const session = new CoopSession(network, server);
    const first = await startClient(network, "first player");
    const second = await startClient(network, "second player");
    session.clients.push(first, second);
    const config = server.world.resources.get(SwarmConfig);
    const startLives = config.ship.startLives;

    await session.run(SETTLE_TICKS);
    expect(server.state.phase === SwarmPhase.Title && shipsIn(server.world).length === 0,
        `an empty server idles on its title phase with no ship (${server.state.phase})`);
    expect(server.world.resources.get(SceneLoader).active()?.path === GAMEPLAY_SCENE && shipsIn(server.world).length === 0,
        "the server runs the gameplay scene and removed its scene-placed ship");
    const positionStep = server.world.resources.get(NetworkSettings).positionQuantizeStep;
    expect(positionStep === NETWORK_POSITION_STEP_UNITS,
        `the network settings asset quantizes positions to the step ships snap to (${positionStep}, ships ${NETWORK_POSITION_STEP_UNITS})`);

    first.client.connect(server.url);
    const firstJoined = await session.runUntil(() => playsWithOwnPredictedShip(first), MAX_JOIN_TICKS);
    expect(firstJoined, `the first player joins into the gameplay scene with its own predicted ship (${first.client.state})`);
    expect(first.owner === FIRST_PLAYER && server.state.phase === SwarmPhase.Playing,
        `the first player to join starts the game on the server (${server.state.phase})`);
    const firstMirrored = await session.runUntil(() => first.state.phase === SwarmPhase.Playing);
    expect(firstMirrored && first.state.lives === startLives, `the first player's HUD state follows the server's scoreboard (${first.state.phase}, ${first.state.lives} lives)`);

    second.client.connect(server.url);
    const secondJoined = await session.runUntil(() => playsWithOwnPredictedShip(second)
        && shipsIn(first.world).length === TWO_SHIPS && shipsIn(second.world).length === TWO_SHIPS, MAX_JOIN_TICKS);
    expect(secondJoined, "the second player joins with its own predicted ship and both players see two ships");
    const serverShips = shipsIn(server.world);
    expect(serverShips.length === TWO_SHIPS && serverShips[0].name === `ship ${FIRST_PLAYER}` && serverShips[1].name === `ship ${SECOND_PLAYER}`,
        `the server spawned one named ship per player (${serverShips.map(ship => ship.name).join(", ")})`);
    expect(serverShips.length === TWO_SHIPS && (serverShips[0].x !== serverShips[1].x || serverShips[0].y !== serverShips[1].y),
        `the players' ships start apart (${serverShips.map(ship => `${ship.x},${ship.y}`).join(" and ")})`);
    expect(first.ownShip()?.predicted === true && shipOf(first.world, SECOND_PLAYER)?.interpolated === true,
        "the first player predicts its own ship and interpolates the other");

    const firstStart = shipOf(server.world, FIRST_PLAYER)!, secondStart = shipOf(server.world, SECOND_PLAYER)!;
    const firstMispredictionsBeforeMoving = first.stats().mispredictionCount, secondMispredictionsBeforeMoving = second.stats().mispredictionCount;
    first.hold([Key.D]);
    second.hold([Key.A]);
    await session.run(MOVE_TICKS);
    first.hold(NO_KEYS);
    second.hold(NO_KEYS);
    await session.run(SETTLE_TICKS);
    const firstMoved = shipOf(server.world, FIRST_PLAYER)!, secondMoved = shipOf(server.world, SECOND_PLAYER)!;
    expect(firstMoved.x > firstStart.x && secondMoved.x < secondStart.x,
        `each player's input moves its own ship on the server (${firstStart.x} -> ${firstMoved.x}, ${secondStart.x} -> ${secondMoved.x})`);
    expect(first.ownShip()?.x === firstMoved.x && shipOf(second.world, FIRST_PLAYER)?.x === firstMoved.x,
        `the first ship settles where the server has it, predicted and interpolated (${first.ownShip()?.x}, ${shipOf(second.world, FIRST_PLAYER)?.x}, server ${firstMoved.x})`);
    expect(second.ownShip()?.x === secondMoved.x && shipOf(first.world, SECOND_PLAYER)?.x === secondMoved.x,
        `the second ship settles where the server has it, predicted and interpolated (${second.ownShip()?.x}, ${shipOf(first.world, SECOND_PLAYER)?.x}, server ${secondMoved.x})`);
    expect(first.stats().mispredictionCount === firstMispredictionsBeforeMoving && second.stats().mispredictionCount === secondMispredictionsBeforeMoving,
        `moving the ships mispredicts nothing (first ${firstMispredictionsBeforeMoving} -> ${first.stats().mispredictionCount}, second ${secondMispredictionsBeforeMoving} -> ${second.stats().mispredictionCount})`);

    server.state.lives = SAFE_LIVES;
    const wave = await session.runUntil(() => liveEnemiesIn(server.world).length > 0 && session.clients.every(client => liveEnemiesIn(client.world).length > 0));
    expect(wave, `the server's wave shows on both players (${liveEnemiesIn(server.world).length} on the server, ${session.clients.map(client => liveEnemiesIn(client.world).length).join(" and ")} drawn)`);

    const killed = await session.runUntil(() => server.state.kills > 0, MAX_WAIT_TICKS, () => first.aimAtNearestEnemy());
    first.hold(NO_KEYS);
    expect(killed && server.state.score > 0, `the first player's bullets kill on the server (${server.state.kills} kills, score ${server.state.score})`);
    const scoreShown = await session.runUntil(() => sameScoreEverywhere(session));
    expect(scoreShown, `the shared score reaches both players' HUDs (server ${server.state.score}, ${session.clients.map(statusLineOf).join(" and ")})`);
    const comboShown = await session.runUntil(() => server.state.bestCombo > NO_COMBO && session.clients.every(client => client.state.bestCombo === server.state.bestCombo));
    expect(comboShown, `the team's best combo reaches both players (server ${server.state.bestCombo}, ${session.clients.map(client => client.state.bestCombo).join(" and ")})`);

    expect(session.clients.every(client => client.screen.text().includes(NETWORK_STATS_PREFIX)), "both players' HUDs show the network stats line");

    const magazine = config.augments.list.findIndex(augment => augment.magazineCapacityAdded > 0);
    server.state.augmentChoices = [magazine];
    server.state.phase = SwarmPhase.Choosing;
    const choiceShown = await session.runUntil(() => session.clients.every(client => client.state.phase === SwarmPhase.Choosing
        && client.state.augmentChoices[FIRST_CHOICE] === magazine && client.screen.text().includes(config.augments.list[magazine].name)));
    expect(choiceShown, `both players see the team's augment choice (${session.clients.map(client => client.state.augmentChoices.join(",")).join(" and ")})`);
    second.tap(Key.Num1);
    const picked = await session.runUntil(() => server.state.phase === SwarmPhase.Playing);
    const capacity = shipLoadoutOf(server.world).magazineCapacity;
    const magazines = shipMagazinesIn(server.world);
    expect(picked && picksOf(server.state.augmentPicks, magazine) === ONE_PICK && capacity > NO_MAGAZINE && magazines.length === TWO_SHIPS && magazines.every(shots => shots === capacity),
        `the second player's pick of ${config.augments.list[magazine].name} loads every ship's magazine on the server (${magazines.join(", ")} of ${capacity})`);
    const loadoutShared = await session.runUntil(() => session.clients.every(client => picksOf(client.state.augmentPicks, magazine) === ONE_PICK
        && shipLoadoutOf(client.world).magazineCapacity === capacity && client.state.phase === SwarmPhase.Playing));
    expect(loadoutShared, `every player's ship loadout takes the team's augment (${session.clients.map(client => shipLoadoutOf(client.world).magazineCapacity).join(" and ")} shots)`);

    const bombsBefore = server.state.bombs;
    second.tap(Key.Space);
    const bombed = await session.runUntil(() => server.state.bombs < bombsBefore);
    expect(bombed, `the second player's bomb press drops one of the team's bombs on the server (${bombsBefore} -> ${server.state.bombs})`);
    const sawShockwave = new Set<CoopClient>();
    const shockwavesShown = await session.runUntil(() => {
        for (const client of session.clients) if (shockwavesIn(client.world) > 0) sawShockwave.add(client);
        return sawShockwave.size === session.clients.length;
    });
    expect(shockwavesShown, `both players draw the bomb's shockwave from the replicated bomb count (${sawShockwave.size} of ${session.clients.length})`);

    server.state.lives = startLives;
    const livesBefore = server.state.lives;
    const hit = await session.runUntil(() => server.state.lives < livesBefore);
    expect(hit, `an enemy reaching a ship costs the team a life (${livesBefore} -> ${server.state.lives})`);
    const livesShown = await session.runUntil(() => session.clients.every(client => client.state.lives === server.state.lives
        && client.screen.text().includes(`LIVES ${server.state.lives} `)));
    expect(livesShown, `both players' HUDs show the team's lives (${session.clients.map(client => client.state.lives).join(" and ")})`);
    const hitShip = shipsIn(server.world).find(ship => ship.hitsTaken > 0);
    expect(hitShip !== undefined, `the server counted the hit on the ship that was touched (${shipsIn(server.world).map(ship => ship.hitsTaken).join(", ")})`);

    server.state.lives = SAFE_LIVES;
    clearServerWave(server.world, server.state);
    const fieldCleared = await session.runUntil(() => server.state.intermissionRemainingMs > 0 && liveEnemiesIn(server.world).length === 0);
    server.state.intermissionRemainingMs = HELD_INTERMISSION_MS;
    expect(fieldCleared, "the server's field is cleared for the spitter shot checks");
    const shotPrefab = enemyShotPrefabOf(server.world);
    spawnOnServer(server.world, shotPrefab, FAR_SHOT_X_UNITS, FAR_SHOT_Y_UNITS);
    const shotShown = await session.runUntil(() => session.clients.every(client => enemyShotsIn(client.world) > 0));
    expect(shotShown, "a spitter shot spawned on the server reaches both players as a ghost");
    const vulnerable = await session.runUntil(() => everyShipVulnerable(server.world));
    const shotTarget = shipOf(server.world, SECOND_PLAYER)!;
    const livesBeforeShot = server.state.lives;
    spawnOnServer(server.world, shotPrefab, shotTarget.x, shotTarget.y);
    const shotHit = await session.runUntil(() => server.state.lives < livesBeforeShot);
    expect(vulnerable && shotHit && shipOf(server.world, SECOND_PLAYER)!.hitsTaken > shotTarget.hitsTaken,
        `a spitter shot hits whichever ship it reaches (${livesBeforeShot} -> ${server.state.lives} lives, second ship hits ${shotTarget.hitsTaken} -> ${shipOf(server.world, SECOND_PLAYER)?.hitsTaken})`);
    await checkCoopBoss(session, config, second);
    server.state.intermissionRemainingMs = config.waves.intermissionMs;

    second.client.disconnect();
    const left = await session.runUntil(() => shipsIn(server.world).length === ONE_SHIP && shipsIn(first.world).length === ONE_SHIP);
    expect(left && shipOf(server.world, SECOND_PLAYER) === undefined && shipOf(first.world, SECOND_PLAYER) === undefined,
        "a player leaving removes its ship on the server and on the other player");
    session.clients.splice(session.clients.indexOf(second), 1);

    server.state.lives = LAST_LIFE;
    const over = await session.runUntil(() => server.state.phase === SwarmPhase.GameOver);
    expect(over, `losing the team's last life ends the game (${server.state.phase})`);
    const overShown = await session.runUntil(() => first.state.phase === SwarmPhase.GameOver && first.screen.text().includes("GAME OVER"));
    expect(overShown, "the remaining player sees the game over screen");

    first.tap(Key.R);
    const restarted = await session.runUntil(() => server.state.phase === SwarmPhase.Playing);
    expect(restarted && server.state.score === 0 && server.state.lives === startLives, `the player's restart restarts the server's game (${server.state.phase}, score ${server.state.score}, ${server.state.lives} lives)`);
    const restartShown = await session.runUntil(() => first.state.phase === SwarmPhase.Playing && first.state.score === 0 && first.state.lives === startLives);
    expect(restartShown, "the restarted game reaches the player");

    log(`first player stats: ${formatNetworkStats(first.stats())}`);
    log(`server stats: ${formatNetworkStats(server.world.resources.getOrCreate(NetworkStats))}`);
    expect(errors.length === 0, `no errors logged${errors.length > 0 ? ": " + errors.join(" | ") : ""}`);
    expect(warnings.length === 0, `no network warnings logged${warnings.length > 0 ? ": " + warnings.join(" | ") : ""}`);
    consoleOverride.removeConsoleEventListener(recorder);

    if (failures > 0) {
        console.error(`${failures} swarm co-op integration failures`);
        process.exit(1);
    }
    log("swarm co-op integration test OK");
    process.exit(0);
}

void main();
