import {App, createSystems, EntityQuery, NetworkRoles} from "../../../src/engine/core";
import type {DebugWorld, World} from "../../../src/engine/core";
import {Input, Key, NO_MODIFIERS} from "../../../src/engine/input";
import {GhostOwner, InterpolatedGhost, NETWORK_SYSTEMS, NetworkClient, NetworkClientState, networkLinkSettingsOf, NetworkServer, NetworkStats, NO_GHOST_OWNER, PredictedGhost} from "../../../src/engine/network";
import type {SchemaEntry} from "../../../src/engine/scene";
import {LocalPosition} from "../../../src/engine/translation";
import {consoleOverride} from "../../../src/engine/debugging";
import {originalConsole} from "../../../src/engine/debugging/originalConsole";
import {MemoryNetwork, memoryNetworkUrl} from "../../../src/engine/testing/memoryNetwork";
import type {MemoryNetworkConditions} from "../../../src/engine/testing/memoryNetwork";
import {MemoryPlatform, MemoryTerminal} from "../../../src/engine/testing/memoryPlatform";
import {AnsiCellPresenter, nodePlatform} from "../../../src/hosts/terminal";
import {backendTypeNames} from "../../../src/toolchain/generate/reachability";
import {startCellsDemo} from "../../support/demoProjects";
import type {DemoProject} from "../../support/demoProjects";
import {pendingWorkSettled} from "../../support/demoFrameHashScripts";
import {startProject as startTanksProject} from "../../../demo/tanks/generated/game";
import {generatedCellsSchemas} from "../../../demo/tanks/generated/schemas.cells";
import {generatedPixelsSchemas} from "../../../demo/tanks/generated/schemas.pixels";
import {generatedCellsPasses, generatedCellsSystems} from "../../../demo/tanks/generated/systems.cells";
import {generatedPixelsPasses, generatedPixelsSystems} from "../../../demo/tanks/generated/systems.pixels";
import {TanksConfig} from "../../../demo/tanks/generated/config";
import {ALIVE, Crate, DUMMY_OWNER, NO_PLAYER, Shell, Tank, TankRound} from "../../../demo/tanks/scripts/components";

const TANKS_PROJECT: DemoProject = {
    directory: "demo/tanks",
    startProject: startTanksProject,
    cells: {passes: generatedCellsPasses, systems: generatedCellsSystems, schemas: generatedCellsSchemas},
    pixels: {passes: generatedPixelsPasses, systems: generatedPixelsSystems, schemas: generatedPixelsSchemas},
};

const NETWORK_SEED = 20261208;
const TICKS_PER_SECOND = 60;
const TICK_MS = 1000 / TICKS_PER_SECOND;
const ANY_FREE_PORT = 0;
const TERMINAL_SIZE = {columns: 100, rows: 30};
const CONDITIONS: MemoryNetworkConditions = {oneWayLatencyMs: 40, jitterMs: 8, lossFraction: 0, retransmitDelayMs: 0};
const SERVER_HOST_SCHEMAS: readonly SchemaEntry[] = [{kind: "otherBackendTypes", names: backendTypeNames()}];
const SETTLE_TICKS = TICKS_PER_SECOND;
const MAX_WAIT_TICKS = 10 * TICKS_PER_SECOND;
const FIRST_PLAYER = 1;
const SECOND_PLAYER = 2;
const ONE_TANK = 1;
const TWO_TANKS = 2;
const ONE_ROUND = 1;
const ONE_KILL = 1;
const NO_KILLS = 0;
const ONE_TICK = 1;
const NONE = 0;
const FIRST_SPAWN_POINT = 0;
const LOWEST_X = 0;
const EAST = 0;
const WEST = 8;
const SHOOTER_X = -25;
const TARGET_X = 5;
const DUEL_ROW_Y = -17.5;
const PUSHER_X = -35;
const CRATE_ROW_Y = 0;
const CRATE_START_X = -28;
const PUSHED_CRATE_MIN_X = -26;
const PUSH_TICKS = TICKS_PER_SECOND;
const ROW_TOLERANCE_UNITS = 1;
const REPLICATED_POSITION_TOLERANCE_UNITS = 1 / 32;
const NO_KEYS: readonly Key[] = [];
const NETWORK_WARNINGS = ["GhostReceiveSystem", "GhostSendSystem", "NetworkClientSystem", "NetworkClient:"];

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

interface TankView {
    readonly owner: number;
    readonly player: number;
    readonly x: number;
    readonly y: number;
    readonly kills: number;
    readonly respawnRemainingTicks: number;
    readonly predicted: boolean;
    readonly interpolated: boolean;
}

function tanksIn(world: World): TankView[] {
    const tanks: TankView[] = [];
    const query = new EntityQuery(world, [Tank, GhostOwner]);
    query.stream({read: {tank: Tank, owner: GhostOwner}, optional: {predicted: PredictedGhost, interpolated: InterpolatedGhost}}).forEach(({tank, owner, predicted, interpolated}) => tanks.push({
        owner: owner.connectionId,
        player: tank.playerNumber,
        x: tank.xUnits,
        y: tank.yUnits,
        kills: tank.kills,
        respawnRemainingTicks: tank.respawnRemainingTicks,
        predicted: predicted !== undefined,
        interpolated: interpolated !== undefined,
    }));
    query.dispose();
    return tanks.sort((a, b) => a.player - b.player);
}

function playerTanksIn(world: World): TankView[] {
    return tanksIn(world).filter(tank => tank.player !== NO_PLAYER);
}

function tankOf(world: World, player: number): TankView | undefined {
    return tanksIn(world).find(tank => tank.player === player);
}

function countIn(world: World, type: typeof Shell | typeof Crate | typeof TankRound): number {
    const query = new EntityQuery(world, [type]);
    const count = query.entityCountIncludingDisabled();
    query.dispose();
    return count;
}

function placeTank(world: World, player: number, x: number, y: number, heading: number): void {
    const query = new EntityQuery(world, [Tank, LocalPosition]);
    query.stream({write: {tank: Tank, position: LocalPosition}}).forEach(({tank, position}) => {
        if (tank.playerNumber !== player) return;
        position.x = tank.xUnits = x;
        position.y = tank.yUnits = y;
        tank.heading = heading;
    });
    query.dispose();
}

function setKills(world: World, player: number, kills: number): void {
    const query = new EntityQuery(world, [Tank]);
    query.stream({write: {tank: Tank}}).forEach(({tank}) => {
        if (tank.playerNumber === player) tank.kills = kills;
    });
    query.dispose();
}

function crateXAt(world: World, y: number): number[] {
    const xs: number[] = [];
    const query = new EntityQuery(world, [Crate, LocalPosition]);
    query.stream({read: {position: LocalPosition}}).forEach(({position}) => {
        if (Math.abs(position.y - y) < ROW_TOLERANCE_UNITS) xs.push(position.x);
    });
    query.dispose();
    return xs.sort((a, b) => a - b);
}

function mispredictionsOf(player: Player): number {
    return player.world.resources.getOrCreate(NetworkStats).mispredictionCount;
}

function firstCrateXAt(world: World, y: number): number {
    return crateXAt(world, y)[LOWEST_X] ?? Number.NaN;
}

function winnerIn(world: World): number {
    let winner = NO_PLAYER;
    const query = new EntityQuery(world, [TankRound]);
    query.stream({read: {round: TankRound}}).forEach(({round}) => {
        winner = round.winnerPlayer;
    });
    query.dispose();
    return winner;
}

class Player {
    private held = new Set<Key>();

    public constructor(public readonly label: string, public readonly world: DebugWorld, public readonly client: NetworkClient | undefined) {
    }

    public get owner(): number {
        return this.client?.connectionId ?? NO_GHOST_OWNER;
    }

    public hold(keys: readonly Key[]): void {
        const input = this.world.resources.getOrCreate(Input), next = new Set(keys);
        for (const key of this.held) if (!next.has(key)) input.enqueue({type: "keyUp", key, ...NO_MODIFIERS});
        for (const key of next) if (!this.held.has(key)) input.enqueue({type: "keyDown", key, repeat: false, ...NO_MODIFIERS});
        this.held = next;
    }

    public ownTank(): TankView | undefined {
        return tanksIn(this.world).find(tank => tank.owner === this.owner && tank.player !== NO_PLAYER);
    }
}

class Session {
    public readonly players: Player[] = [];

    public constructor(public readonly network: MemoryNetwork | undefined, public readonly server: World | undefined) {
    }

    public async runUntil(done: () => boolean, maxTicks: number = MAX_WAIT_TICKS): Promise<boolean> {
        for (let tick = 0; tick < maxTicks; tick++) {
            if (done()) return true;
            await this.run(ONE_TICK);
        }
        return done();
    }

    public async run(ticks: number): Promise<void> {
        for (let tick = 0; tick < ticks; tick++) {
            this.network?.advance(TICK_MS);
            this.server?.step(TICK_MS);
            for (const player of this.players) player.world.step(TICK_MS);
            await pendingWorkSettled();
        }
    }
}

function projectPlatform(): MemoryPlatform {
    return new MemoryPlatform({fileSource: nodePlatform().files});
}

async function startServer(network: MemoryNetwork): Promise<{world: World, url: string}> {
    const world = new App({platform: projectPlatform()}).createWorld();
    createSystems(world, NETWORK_SYSTEMS, NetworkRoles.Server);
    await TANKS_PROJECT.startProject(world, {directory: TANKS_PROJECT.directory, networkRoles: NetworkRoles.Server, hostSchemas: SERVER_HOST_SCHEMAS});
    const listener = world.resources.getOrCreate(NetworkServer).listen(network.serverTransport, ANY_FREE_PORT, networkLinkSettingsOf(world), network.now);
    return {world, url: memoryNetworkUrl(listener.port)};
}

async function startPlayer(label: string, network: MemoryNetwork | undefined): Promise<Player> {
    const world = new App({platform: projectPlatform()}).createDebugWorld();
    const client = network === undefined ? undefined : world.resources.insert(new NetworkClient(network.clientTransport, network.now));
    await startCellsDemo(world, new AnsiCellPresenter(new MemoryTerminal(TERMINAL_SIZE)), TANKS_PROJECT);
    return new Player(label, world, client);
}

async function checkMatch(): Promise<void> {
    const network = new MemoryNetwork({seed: NETWORK_SEED, conditions: CONDITIONS});
    const server = await startServer(network);
    const session = new Session(network, server.world);
    const first = await startPlayer("first player", network), second = await startPlayer("second player", network);
    session.players.push(first, second);
    await session.run(SETTLE_TICKS);
    expect(playerTanksIn(server.world).length === NONE && countIn(server.world, TankRound) === ONE_ROUND && countIn(server.world, Crate) > NONE,
        "an empty server runs the round with its crates and no tank");

    first.client!.connect(server.url);
    second.client!.connect(server.url);
    const joined = await session.runUntil(() => [first, second].every(player => player.client!.state === NetworkClientState.Connected
        && playerTanksIn(player.world).length === TWO_TANKS && player.ownTank()?.predicted === true));
    expect(joined, "both players join and each sees two tanks, its own predicted");
    expect(playerTanksIn(server.world).length === TWO_TANKS && tankOf(server.world, FIRST_PLAYER)?.owner === first.owner && tankOf(server.world, SECOND_PLAYER)?.owner === second.owner,
        `the server spawned one tank per player (${playerTanksIn(server.world).map(tank => `P${tank.player} owner ${tank.owner}`).join(", ")})`);
    expect([first, second].every(player => tanksIn(player.world).length === TWO_TANKS && countIn(player.world, TankRound) === ONE_ROUND),
        "the players' offline tanks, dummies and round were removed when they joined");
    expect(tankOf(first.world, SECOND_PLAYER)?.interpolated === true && tankOf(second.world, FIRST_PLAYER)?.interpolated === true,
        "each player interpolates the other player's tank");

    placeTank(server.world, FIRST_PLAYER, PUSHER_X, CRATE_ROW_Y, EAST);
    const pusherPlaced = await session.runUntil(() => first.ownTank()?.x === PUSHER_X && first.ownTank()?.y === CRATE_ROW_Y);
    await session.run(SETTLE_TICKS);
    const mispredictionsBeforePush = mispredictionsOf(first);
    first.hold([Key.W]);
    await session.run(PUSH_TICKS);
    first.hold(NO_KEYS);
    await session.run(SETTLE_TICKS);
    const serverCrateX = firstCrateXAt(server.world, CRATE_ROW_Y);
    expect(pusherPlaced && serverCrateX > PUSHED_CRATE_MIN_X, `the first player drives its predicted tank into a crate and the server pushes the crate (x ${CRATE_START_X} -> ${serverCrateX})`);
    const pushSeen = await session.runUntil(() => [first, second].every(player => Math.abs(firstCrateXAt(player.world, CRATE_ROW_Y) - serverCrateX) <= REPLICATED_POSITION_TOLERANCE_UNITS));
    expect(pushSeen, `both players see the pushed crate where the server has it (${[first, second].map(player => firstCrateXAt(player.world, CRATE_ROW_Y)).join(", ")})`);
    expect(mispredictionsOf(first) === mispredictionsBeforePush, `driving and pushing the crate cost the first player no misprediction (${mispredictionsBeforePush} -> ${mispredictionsOf(first)})`);

    placeTank(server.world, FIRST_PLAYER, SHOOTER_X, DUEL_ROW_Y, EAST);
    placeTank(server.world, SECOND_PLAYER, TARGET_X, DUEL_ROW_Y, WEST);
    const placed = await session.runUntil(() => [first, second].every(player => {
        const shooter = tankOf(player.world, FIRST_PLAYER), target = tankOf(player.world, SECOND_PLAYER);
        return shooter?.x === SHOOTER_X && shooter.y === DUEL_ROW_Y && target?.x === TARGET_X && target.y === DUEL_ROW_Y;
    }));
    expect(placed, "both players see the tanks the server faced each other on one row");

    first.hold([Key.Space]);
    const shellSeen = await session.runUntil(() => countIn(first.world, Shell) > NONE && countIn(second.world, Shell) > NONE);
    first.hold(NO_KEYS);
    expect(shellSeen, "the first player's shell appears on both players");
    const killed = await session.runUntil(() => (tankOf(server.world, SECOND_PLAYER)?.respawnRemainingTicks ?? ALIVE) > ALIVE);
    expect(killed && tankOf(server.world, FIRST_PLAYER)?.kills === ONE_KILL, `the shell destroys the second tank on the server and credits the first player (${tankOf(server.world, FIRST_PLAYER)?.kills} kills)`);
    const seenDead = await session.runUntil(() => (second.ownTank()?.respawnRemainingTicks ?? ALIVE) > ALIVE);
    expect(seenDead, "the second player sees its own tank destroyed");
    const killsShown = await session.runUntil(() => [first, second].every(player => tankOf(player.world, FIRST_PLAYER)?.kills === ONE_KILL));
    expect(killsShown, "both players see the first player's kill");
    const respawned = await session.runUntil(() => second.ownTank()?.respawnRemainingTicks === ALIVE && tankOf(server.world, SECOND_PLAYER)?.respawnRemainingTicks === ALIVE);
    expect(respawned, "the destroyed tank respawns on the server and on its player");
    log(`first player prediction: ${first.world.resources.getOrCreate(NetworkStats).mispredictionCount} mispredictions`);

    second.client!.disconnect();
    const left = await session.runUntil(() => playerTanksIn(server.world).length === ONE_TANK && playerTanksIn(first.world).length === ONE_TANK);
    expect(left, "a player leaving removes its tank on the server and on the other player");
}

async function checkOffline(): Promise<void> {
    const player = await startPlayer("offline player", undefined);
    const session = new Session(undefined, undefined);
    session.players.push(player);
    const config = player.world.resources.get(TanksConfig);
    const ready = await session.runUntil(() => player.ownTank() !== undefined && tanksIn(player.world).filter(tank => tank.owner === DUMMY_OWNER).length === config.dummyPoints.length);
    expect(ready, `offline play spawns the player's tank and ${config.dummyPoints.length} dummies`);

    player.hold([Key.Space]);
    const dummyHit = await session.runUntil(() => player.ownTank()?.kills === ONE_KILL);
    player.hold(NO_KEYS);
    expect(dummyHit && tanksIn(player.world).some(tank => tank.owner === DUMMY_OWNER && tank.respawnRemainingTicks > ALIVE), "a shell into the dummy ahead destroys it and counts a kill");
    const dummyBack = await session.runUntil(() => tanksIn(player.world).every(tank => tank.respawnRemainingTicks === ALIVE));
    expect(dummyBack, "the dummy respawns");

    placeTank(player.world, FIRST_PLAYER, PUSHER_X, CRATE_ROW_Y, EAST);
    await session.run(ONE_TICK);
    player.hold([Key.W]);
    await session.run(PUSH_TICKS);
    player.hold(NO_KEYS);
    const crates = crateXAt(player.world, CRATE_ROW_Y);
    expect(crates.length > NONE && crates[LOWEST_X] > PUSHED_CRATE_MIN_X, `driving into a crate pushes it (from x ${CRATE_START_X} to ${crates[LOWEST_X]})`);

    placeTank(player.world, FIRST_PLAYER, config.spawnPoints[FIRST_SPAWN_POINT].xUnits, config.spawnPoints[FIRST_SPAWN_POINT].yUnits, EAST);
    setKills(player.world, FIRST_PLAYER, config.killsToWin - ONE_KILL);
    await session.run(ONE_TICK);
    player.hold([Key.Space]);
    const won = await session.runUntil(() => winnerIn(player.world) === FIRST_PLAYER);
    player.hold(NO_KEYS);
    expect(won, `the ${config.killsToWin}th kill wins the round`);
    const reset = await session.runUntil(() => winnerIn(player.world) === NO_PLAYER && player.ownTank()?.kills === NO_KILLS);
    expect(reset, "the round resets after the win banner");
}

async function main(): Promise<void> {
    await checkMatch();
    await checkOffline();
    expect(errors.length === 0, `no errors logged${errors.length > 0 ? ": " + errors.join(" | ") : ""}`);
    expect(warnings.length === 0, `no network warnings logged${warnings.length > 0 ? ": " + warnings.join(" | ") : ""}`);
    consoleOverride.removeConsoleEventListener(recorder);
    if (failures > 0) {
        console.error(`${failures} tanks integration failures`);
        process.exit(1);
    }
    log("tanks integration test OK");
    process.exit(0);
}

void main();
