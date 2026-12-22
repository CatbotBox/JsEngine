import {App, EntityQuery} from "../../../src/engine/core";
import type {DebugWorld, Entity, World} from "../../../src/engine/core";
import {Input, Key, NO_MODIFIERS} from "../../../src/engine/input";
import {ACTION_NOT_HELD, ActionInput, actionInputValue, GhostOwner, InterpolatedGhost, NetworkClient, NetworkClientState, NetworkStats, NO_GHOST_OWNER, PredictedGhost, PredictionTick, writeActionInputValue} from "../../../src/engine/network";
import {SceneLoader} from "../../../src/engine/scene";
import {UiInteractable} from "../../../src/engine/ui";
import {LocalPosition} from "../../../src/engine/translation";
import {consoleOverride} from "../../../src/engine/debugging";
import {originalConsole} from "../../../src/engine/debugging/originalConsole";
import {MemoryNetwork} from "../../../src/engine/testing/memoryNetwork";
import type {MemoryNetworkConditions} from "../../../src/engine/testing/memoryNetwork";
import {MemoryPlatform, MemoryTerminal} from "../../../src/engine/testing/memoryPlatform";
import {AnsiCellPresenter, nodePlatform} from "../../../src/hosts/terminal";
import {startCellsDemo, TANKS_PROJECT} from "../../support/demoProjects";
import {pendingWorkSettled} from "../../support/demoFrameHashScripts";
import {ServerMode, TanksConfig, TanksPhase, TanksState} from "../../../demo/tanks/generated/config";
import {startTanksServer} from "../../support/tanks/tanksServer";
import type {TanksServer} from "../../support/tanks/tanksServer";
import {projectInputActionsOf} from "../../../demo/tanks/generated/inputActions";
import type {StageConfig, TankSpawnPoint} from "../../../demo/tanks/generated/config";
import {BOT_OWNER, BOT_TEAM, Crate, isAlive, isExpired, NO_PLAYER, Shell, StaticBlock, Tank, TankRound} from "../../../demo/tanks/scripts/components";
import {BotSight, TankBot} from "../../../demo/tanks/scripts/bots/tankBot";
import {headingToward, signedHeadingOffset} from "../../../demo/tanks/scripts/directions";
import {playerTintOf, tankTintOf} from "../../../demo/tanks/scripts/look/playerTints";
import {TankSoundLog} from "../../support/tanks/tankSoundLog";
import {insertSaveData} from "../../support/tanks/tanksSaves";
import {TanksEffect} from "../../../demo/tanks/scripts/look/lookComponents";
import {Decal} from "../../../demo/tanks/scripts/fx/decals";
import {TanksMenuAction, TanksMenuButton} from "../../../demo/tanks/scripts/ui/menu/menuComponents";
import {TITLE_SCENE_FILE} from "../../../demo/tanks/scripts/flow/runPhases";
import {ticksOf} from "../../../demo/tanks/scripts/session";

const NETWORK_SEED = 20261208;
const TICKS_PER_SECOND = 60;
const TICK_MS = 1000 / TICKS_PER_SECOND;
const TERMINAL_SIZE = {columns: 100, rows: 30};
const CONDITIONS: MemoryNetworkConditions = {oneWayLatencyMs: 40, jitterMs: 8, lossFraction: 0, retransmitDelayMs: 0};
const SETTLE_TICKS = TICKS_PER_SECOND;
const MAX_WAIT_TICKS = 10 * TICKS_PER_SECOND;
const FIRST_PLAYER = 1;
const SECOND_PLAYER = 2;
const ONE_TANK = 1;
const TWO_TANKS = 2;
const ONE_ROUND = 1;
const ONE_KILL = 1;
const TWO_KILLS = 2;
const ONE_HIT_POINT = 1;
const NO_KILLS = 0;
const ONE_TICK = 1;
const NONE = 0;
const FIRST_SPAWN_POINT = 0;
const FIRST_BOT = 0;
const LOWEST_X = 0;
const EAST = 0;
const WEST = 8;
const SHOOTER_X = -25;
const BOT_TARGET_X = -20;
const TANK_HALF_WIDTH_UNITS = 2.5;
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
const IDLE_SAMPLE_TICKS = TICKS_PER_SECOND / 2;
const NO_BYTES = 0;
const SNAPSHOT_TICK_BYTES = 4;
const SNAPSHOT_SECTION_COUNT_BYTES = 5;
const IDLE_SNAPSHOT_MAX_BYTES = SNAPSHOT_TICK_BYTES + SNAPSHOT_SECTION_COUNT_BYTES;
const SLIDE_MARGIN_UNITS = 2;
const EFFECTS_FADE_TICKS = 2 * TICKS_PER_SECOND;
const BOT_SESSION_TICKS = 20 * TICKS_PER_SECOND;
const BOT_MIN_MOVE_UNITS = 2;
const NO_TICK = -1;
const CENTRE_PAN = 0;
const ONE_SHOT = 1;
const MAX_PLAYS_OF_ONE_SOUND_PER_FRAME = 1;
const TANK_WIDTH_UNITS = 2 * TANK_HALF_WIDTH_UNITS;
const HEAD_ON_PLAYER_X = -20;
const HEAD_ON_BOT_X = 0;
const HEAD_ON_TICKS = 2 * TICKS_PER_SECOND;
const DRIVE_AWAY_TICKS = TICKS_PER_SECOND / 2;
const FULL_THROTTLE = 1;
const RUSHER = 0;
const FLANKER = 1;
const SNIPER = 2;
const NEVER_AIMS_MS = 3_600_000;
const STYLE_SETTLE_TICKS = 12 * TICKS_PER_SECOND;
const SETTLED_SAMPLE_TICKS = TICKS_PER_SECOND;
const SNIPER_START_X = 10;
const APPROACH_START_X = -20;
const RETREAT_WATCH_TICKS = 2 * TICKS_PER_SECOND;
const MIN_RETREAT_UNITS = 4;
const FIRST_BOT_POINT = 0;
const SECOND_BOT_POINT = 1;
const HALF = 0.5;
const FIRING_TARGET_X = -15;
const FIRING_BOT_X = -30;
const NORTH = 12;
const CROSSING_SHOOTER_X = -28;
const CROSSING_ROW_Y = -12;
const CROSSING_TARGET_X = -6;
const CROSSING_START_Y = -5;
const CROSSING_FIRE_Y = -9.5;
const SHOT_STOP_TOLERANCE_TICKS = 1;
const NETWORK_WARNINGS = ["GhostReceiveSystem", "GhostSendSystem", "NetworkClientSystem", "NetworkClient:"];
const FIRST_STAGE = 0;
const SECOND_STAGE = 1;
const SECOND_ROUND = 1;
const TITLE_SETTLE_TICKS = 5;
const PLAY_AREA_HALF_WIDTH_UNITS = 39;
const PLAY_AREA_HALF_HEIGHT_UNITS = 20;

function firstStageOf(config: TanksConfig): StageConfig {
    return config.stages[FIRST_STAGE];
}

function soloSpawnPointsOf(config: TanksConfig): readonly TankSpawnPoint[] {
    return config.arenas[firstStageOf(config).arena].spawnPoints;
}

function freeForAllSpawnPointsOf(config: TanksConfig): readonly TankSpawnPoint[] {
    return config.arenas[config.freeForAll.arenas[0]].spawnPoints;
}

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
    readonly entity: Entity;
    readonly owner: number;
    readonly player: number;
    readonly x: number;
    readonly y: number;
    readonly kills: number;
    readonly alive: boolean;
    readonly protectedUntilTick: number;
    readonly predicted: boolean;
    readonly interpolated: boolean;
}

function tanksIn(world: World): TankView[] {
    const tanks: TankView[] = [];
    const query = new EntityQuery(world, [Tank, GhostOwner, LocalPosition]);
    query.stream({read: {tank: Tank, owner: GhostOwner, position: LocalPosition}, optional: {predicted: PredictedGhost, interpolated: InterpolatedGhost}}, {includeEntity: true}).forEach(({entity, tank, owner, position, predicted, interpolated}) => tanks.push({
        entity,
        owner: owner.connectionId,
        player: tank.playerNumber,
        x: position.x,
        y: position.y,
        kills: tank.kills,
        alive: isAlive(tank),
        protectedUntilTick: tank.protectedUntilTick,
        predicted: predicted !== undefined,
        interpolated: interpolated !== undefined,
    }));
    query.dispose();
    return tanks.sort((a, b) => a.player - b.player);
}

function playerTanksIn(world: World): TankView[] {
    return tanksIn(world).filter(tank => tank.player !== NO_PLAYER);
}

function botTanksIn(world: World): TankView[] {
    return tanksIn(world).filter(tank => tank.owner === BOT_OWNER);
}

function distanceToNearestPoint(x: number, y: number, points: readonly TankSpawnPoint[]): number {
    return Math.min(...points.map(point => Math.hypot(x - point.xUnits, y - point.yUnits)));
}

interface ShellOwnerView {
    readonly entity: Entity;
    readonly owner: number;
}

function shellOwnersIn(world: World): ShellOwnerView[] {
    const shells: ShellOwnerView[] = [];
    const query = new EntityQuery(world, [Shell, GhostOwner]);
    query.stream({read: {owner: GhostOwner}}, {includeEntity: true}).forEach(({entity, owner}) => shells.push({entity, owner: owner.connectionId}));
    query.dispose();
    return shells;
}

function holdBotsStill(world: World): void {
    const bots: Entity[] = [];
    const query = new EntityQuery(world, [TankBot, ActionInput]);
    query.stream({write: {input: ActionInput}}, {includeEntity: true}).forEach(({entity, input}) => {
        bots.push(entity);
        input.held.fill(ACTION_NOT_HELD);
        input.values.fill(ACTION_NOT_HELD);
    });
    query.dispose();
    for (const bot of bots) world.entityManager.removeComponent(bot, TankBot);
}

function giveFreshBotBrain(world: World, entity: Entity, style: number): void {
    const bot = new TankBot();
    bot.style = style;
    world.entityManager.removeComponent(entity, TankBot);
    world.entityManager.addComponent(entity, bot);
}

function removeInteriorWalls(world: World): void {
    const interior: Entity[] = [];
    const query = new EntityQuery(world, [StaticBlock, LocalPosition]);
    query.stream({read: {position: LocalPosition}}, {includeEntity: true}).forEach(({entity, position}) => {
        if (Math.abs(position.x) < PLAY_AREA_HALF_WIDTH_UNITS && Math.abs(position.y) < PLAY_AREA_HALF_HEIGHT_UNITS) interior.push(entity);
    });
    query.dispose();
    for (const wall of interior) world.entityManager.destroyEntity(wall);
}

function pressForTank(world: World, entity: Entity, action: "forward" | "fire", value: number): void {
    const actions = projectInputActionsOf(world);
    const query = new EntityQuery(world, [Tank, ActionInput]);
    query.stream({write: {input: ActionInput}}, {includeEntity: true}).forEach(({entity: candidate, input}) => {
        if (candidate === entity) writeActionInputValue(input, actions[action], value);
    });
    query.dispose();
}

function respawnNextTick(world: World, entity: Entity): void {
    const query = new EntityQuery(world, [Tank]);
    query.stream({write: {tank: Tank}}, {includeEntity: true}).forEach(({entity: candidate, tank}) => {
        if (candidate === entity) tank.respawnTick = world.resources.getOrCreate(PredictionTick).tick + ONE_TICK;
    });
    query.dispose();
}

function tanksOverlap(world: World, first: Entity, second: Entity): boolean {
    const a = tankWithEntity(world, first), b = tankWithEntity(world, second);
    return a !== undefined && b !== undefined && Math.abs(a.x - b.x) < TANK_WIDTH_UNITS && Math.abs(a.y - b.y) < TANK_WIDTH_UNITS;
}

interface BotView {
    readonly entity: Entity;
    readonly style: number;
    readonly x: number;
    readonly y: number;
    readonly heading: number;
    readonly sight: BotSight;
    readonly forward: number;
    readonly back: number;
    readonly wandering: boolean;
}

function botsIn(world: World): BotView[] {
    const actions = projectInputActionsOf(world), bots: BotView[] = [];
    const query = new EntityQuery(world, [TankBot, Tank, LocalPosition, ActionInput]);
    query.stream({read: {bot: TankBot, tank: Tank, position: LocalPosition, input: ActionInput}}, {includeEntity: true}).forEach(({entity, bot, tank, position, input}) => bots.push({
        entity,
        style: tank.botStyle,
        x: position.x,
        y: position.y,
        heading: tank.heading,
        sight: bot.sight,
        forward: actionInputValue(input, actions.forward),
        back: actionInputValue(input, actions.back),
        wandering: world.time.tickCount < bot.wanderUntilTick,
    }));
    query.dispose();
    return bots;
}

function botOfStyle(world: World, style: number): BotView {
    return botsIn(world).find(bot => bot.style === style)!;
}

function stopBotsExcept(world: World, keptStyle: number): void {
    const stopped = botsIn(world).filter(bot => bot.style !== keptStyle).map(bot => bot.entity);
    const query = new EntityQuery(world, [TankBot, ActionInput]);
    query.stream({write: {input: ActionInput}}, {includeEntity: true}).forEach(({entity, input}) => {
        if (!stopped.includes(entity)) return;
        input.held.fill(ACTION_NOT_HELD);
        input.values.fill(ACTION_NOT_HELD);
    });
    query.dispose();
    for (const bot of stopped) world.entityManager.removeComponent(bot, TankBot);
}

function meanOf(values: readonly number[]): number {
    return values.reduce((sum, value) => sum + value, NONE) / values.length;
}

function appended(samples: Map<number, number[]>, key: number, value: number): void {
    const values = samples.get(key);
    if (values === undefined) samples.set(key, [value]);
    else values.push(value);
}

function tankWithEntity(world: World, entity: Entity): TankView | undefined {
    return tanksIn(world).find(tank => tank.entity === entity);
}

function isProtectedNow(world: World, entity: Entity): boolean {
    const tank = tankWithEntity(world, entity);
    return tank !== undefined && world.resources.getOrCreate(PredictionTick).tick < tank.protectedUntilTick;
}

function isVulnerableNow(world: World, entity: Entity): boolean {
    return tankWithEntity(world, entity)?.alive === true && !isProtectedNow(world, entity);
}

function shellXsIn(world: World): number[] {
    const xs: number[] = [];
    const query = new EntityQuery(world, [Shell, LocalPosition]);
    query.stream({read: {position: LocalPosition}}).forEach(({position}) => xs.push(position.x));
    query.dispose();
    return xs;
}

interface ShellView {
    readonly x: number;
    readonly y: number;
    readonly expired: boolean;
}

function shellsIn(world: World): ShellView[] {
    const shells: ShellView[] = [];
    const query = new EntityQuery(world, [Shell, LocalPosition]);
    query.stream({read: {shell: Shell, position: LocalPosition}}).forEach(({shell, position}) => shells.push({x: position.x, y: position.y, expired: isExpired(shell)}));
    query.dispose();
    return shells;
}

function shellTouchesTank(shell: ShellView, tank: TankView, shellRadius: number): boolean {
    const gapX = Math.max(Math.abs(shell.x - tank.x) - TANK_HALF_WIDTH_UNITS, NONE), gapY = Math.max(Math.abs(shell.y - tank.y) - TANK_HALF_WIDTH_UNITS, NONE);
    return gapX * gapX + gapY * gapY < shellRadius * shellRadius;
}

interface ShotWatch {
    maxDrawnX: number;
    reachedTick: number;
    stoppedTick: number;
    targetYWhenStopped: number;
}

function tankOf(world: World, player: number): TankView | undefined {
    return tanksIn(world).find(tank => tank.player === player);
}

function countIn(world: World, type: typeof Shell | typeof Crate | typeof TankRound | typeof TanksEffect): number {
    const query = new EntityQuery(world, [type]);
    const count = query.entityCountIncludingDisabled();
    query.dispose();
    return count;
}

function passingEffectsIn(world: World): Entity[] {
    const effects: Entity[] = [];
    const query = new EntityQuery(world, [TanksEffect]);
    query.stream({read: {effect: TanksEffect}, optional: {decal: Decal}}, {includeEntity: true}).forEach(({entity, decal}) => {
        if (decal === undefined) effects.push(entity);
    });
    query.dispose();
    return effects;
}

function placeTank(world: World, player: number, x: number, y: number, heading: number): void {
    const query = new EntityQuery(world, [Tank, LocalPosition]);
    query.stream({write: {tank: Tank, position: LocalPosition}}).forEach(({tank, position}) => {
        if (tank.playerNumber !== player) return;
        position.x = x;
        position.y = y;
        tank.heading = heading;
    });
    query.dispose();
}

function placeTankEntity(world: World, entity: Entity, x: number, y: number, heading: number): void {
    const query = new EntityQuery(world, [Tank, LocalPosition]);
    query.stream({write: {tank: Tank, position: LocalPosition}}, {includeEntity: true}).forEach(({entity: candidate, tank, position}) => {
        if (candidate !== entity) return;
        position.x = x;
        position.y = y;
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

function firstCrateHitPointsAt(world: World, y: number): number {
    let hitPoints = Number.NaN, lowestX = Number.POSITIVE_INFINITY;
    const query = new EntityQuery(world, [Crate, LocalPosition]);
    query.stream({read: {crate: Crate, position: LocalPosition}}).forEach(({crate, position}) => {
        if (Math.abs(position.y - y) >= ROW_TOLERANCE_UNITS || position.x >= lowestX) return;
        lowestX = position.x;
        hitPoints = crate.hitPoints;
    });
    query.dispose();
    return hitPoints;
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

function isAtSpawnPoint(tank: TankView | undefined, point: TankSpawnPoint): boolean {
    return tank !== undefined && tank.alive && tank.x === point.xUnits && tank.y === point.yUnits;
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

    public tap(key: Key): void {
        const input = this.world.resources.getOrCreate(Input);
        input.enqueue({type: "keyDown", key, repeat: false, ...NO_MODIFIERS});
        input.enqueue({type: "keyUp", key, ...NO_MODIFIERS});
    }

    public ownTank(): TankView | undefined {
        return tanksIn(this.world).find(tank => tank.owner === this.owner && tank.player !== NO_PLAYER);
    }
}

async function watchShot(session: Session, shooter: Player, targetPlayer: number, shellRadius: number): Promise<ShotWatch> {
    const watch: ShotWatch = {maxDrawnX: Number.NEGATIVE_INFINITY, reachedTick: NO_TICK, stoppedTick: NO_TICK, targetYWhenStopped: Number.NaN};
    for (let tick = 0; tick < MAX_WAIT_TICKS && countIn(shooter.world, Shell) > NONE; tick++) {
        await session.run(ONE_TICK);
        const target = tankOf(shooter.world, targetPlayer);
        for (const shell of shellsIn(shooter.world)) {
            if (!shell.expired) watch.maxDrawnX = Math.max(watch.maxDrawnX, shell.x);
            if (watch.reachedTick === NO_TICK && target !== undefined && shellTouchesTank(shell, target, shellRadius)) watch.reachedTick = tick;
            if (watch.stoppedTick !== NO_TICK || !shell.expired) continue;
            watch.stoppedTick = tick;
            watch.targetYWhenStopped = target?.y ?? Number.NaN;
        }
    }
    return watch;
}

function stoppedOnReaching(watch: ShotWatch): boolean {
    return watch.reachedTick !== NO_TICK && watch.stoppedTick !== NO_TICK && Math.abs(watch.stoppedTick - watch.reachedTick) <= SHOT_STOP_TOLERANCE_TICKS;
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

    public async largestServerSnapshotBytesOver(ticks: number): Promise<number> {
        const stats = this.server!.resources.getOrCreate(NetworkStats);
        let largest = NO_BYTES;
        for (let tick = 0; tick < ticks; tick++) {
            await this.run(ONE_TICK);
            largest = Math.max(largest, stats.lastSnapshotBytes);
        }
        return largest;
    }
}

function projectPlatform(): MemoryPlatform {
    return new MemoryPlatform({fileSource: nodePlatform().files});
}

function startServer(network: MemoryNetwork): Promise<TanksServer> {
    return startTanksServer(network, ServerMode.Versus);
}

async function startPlayer(label: string, network: MemoryNetwork | undefined): Promise<Player> {
    const world = new App({platform: projectPlatform()}).createDebugWorld();
    const client = network === undefined ? undefined : world.resources.insert(new NetworkClient(network.clientTransport, network.now));
    await insertSaveData(world);
    await startCellsDemo(world, new AnsiCellPresenter(new MemoryTerminal(TERMINAL_SIZE)), TANKS_PROJECT);
    return new Player(label, world, client);
}

async function stepAlone(world: World, ticks: number): Promise<void> {
    for (let tick = 0; tick < ticks; tick++) {
        world.step(TICK_MS);
        await pendingWorkSettled();
    }
}

async function startSoloPlayer(label: string): Promise<Player> {
    const player = await startPlayer(label, undefined), world = player.world, state = world.resources.get(TanksState);
    await stepAlone(world, TITLE_SETTLE_TICKS);
    const input = world.resources.getOrCreate(Input);
    input.enqueue({type: "keyDown", key: Key.Enter, repeat: false, ...NO_MODIFIERS});
    input.enqueue({type: "keyUp", key: Key.Enter, ...NO_MODIFIERS});
    for (let tick = 0; tick < MAX_WAIT_TICKS && state.phase !== TanksPhase.Playing; tick++) await stepAlone(world, ONE_TICK);
    expect(state.phase === TanksPhase.Playing && state.stage === FIRST_STAGE, `${label}: PLAY on the title screen starts the first stage`);
    return player;
}

async function checkMatch(): Promise<void> {
    const network = new MemoryNetwork({seed: NETWORK_SEED, conditions: CONDITIONS});
    const server = await startServer(network);
    const session = new Session(network, server.world);
    const first = await startPlayer("first player", network), second = await startPlayer("second player", network);
    const firstSounds = new TankSoundLog(), secondSounds = new TankSoundLog();
    firstSounds.install(first.world);
    secondSounds.install(second.world);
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
        "the players' offline tanks, bots and round were removed when they joined");
    expect(tankOf(first.world, SECOND_PLAYER)?.interpolated === true && tankOf(second.world, FIRST_PLAYER)?.interpolated === true,
        "each player interpolates the other player's tank");
    const serverPredictionTick = server.world.resources.tryGet(PredictionTick)?.tick;
    expect(serverPredictionTick === server.world.time.tickCount, `the server's predicted systems simulate the server tick (${serverPredictionTick} at world tick ${server.world.time.tickCount})`);
    await session.run(SETTLE_TICKS);
    const idleBytes = await session.largestServerSnapshotBytesOver(IDLE_SAMPLE_TICKS);
    expect(idleBytes <= IDLE_SNAPSHOT_MAX_BYTES, `an idle match sends at most ${IDLE_SNAPSHOT_MAX_BYTES} bytes per snapshot (largest ${idleBytes})`);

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

    const shellRadius = server.world.resources.get(TanksConfig).shell.radiusUnits, nearFaceX = TARGET_X - TANK_HALF_WIDTH_UNITS;
    const mispredictionsBeforeShot = mispredictionsOf(first);
    first.hold([Key.Space]);
    const shellSeen = await session.runUntil(() => countIn(first.world, Shell) > NONE && countIn(second.world, Shell) > NONE);
    first.hold(NO_KEYS);
    expect(shellSeen, "the first player's shell appears on both players");
    const shot = await watchShot(session, first, SECOND_PLAYER, shellRadius);
    log(`shot at a standing tank: the shooter's shell reached the target at tick ${shot.reachedTick}, stopped at ${shot.stoppedTick}, drawn up to x ${shot.maxDrawnX}`);
    expect(shot.maxDrawnX <= nearFaceX + shellRadius, `the shooter never sees its shell past the standing target's near face (x ${shot.maxDrawnX}, face ${nearFaceX})`);
    expect(stoppedOnReaching(shot), `the shooter sees its shell stop on reaching the standing target (reached tick ${shot.reachedTick}, stopped ${shot.stoppedTick})`);
    await session.runUntil(() => [firstSounds, secondSounds].every(sounds => sounds.playsOf("fire.wav").length > NONE));
    const shotsHeard = [firstSounds, secondSounds].map(sounds => sounds.playsOf("fire.wav").length);
    expect(shotsHeard.every(count => count === ONE_SHOT), `each player hears the shot once, the shooter from its predicted shell (${shotsHeard.join(", ")} plays)`);
    const killed = await session.runUntil(() => tankOf(server.world, SECOND_PLAYER)?.alive === false);
    expect(killed && tankOf(server.world, FIRST_PLAYER)?.kills === ONE_KILL, `the shell destroys the second tank on the server and credits the first player (${tankOf(server.world, FIRST_PLAYER)?.kills} kills)`);
    const seenDead = await session.runUntil(() => second.ownTank()?.alive === false);
    expect(seenDead, "the second player sees its own tank destroyed");
    const explosionsHeard = await session.runUntil(() => [firstSounds, secondSounds].every(sounds => sounds.playsOf("tankExplosion.wav").length === ONE_SHOT));
    expect(explosionsHeard, "both players hear the tank explode once");
    const killsShown = await session.runUntil(() => [first, second].every(player => tankOf(player.world, FIRST_PLAYER)?.kills === ONE_KILL));
    expect(killsShown, "both players see the first player's kill");
    expect(mispredictionsOf(first) === mispredictionsBeforeShot, `the shot at the standing tank costs the shooter no misprediction (${mispredictionsBeforeShot} -> ${mispredictionsOf(first)})`);
    const respawnWaitBytes = await session.largestServerSnapshotBytesOver(IDLE_SAMPLE_TICKS);
    expect(tankOf(server.world, SECOND_PLAYER)?.alive === false && respawnWaitBytes <= IDLE_SNAPSHOT_MAX_BYTES,
        `an idle match sends at most ${IDLE_SNAPSHOT_MAX_BYTES} bytes per snapshot while the destroyed tank waits to respawn (largest ${respawnWaitBytes})`);
    const respawnPoint = freeForAllSpawnPointsOf(server.world.resources.get(TanksConfig))[SECOND_PLAYER - FIRST_PLAYER], seenXs: number[] = [];
    const respawned = await session.runUntil(() => {
        const seen = tankOf(first.world, SECOND_PLAYER);
        if (seen !== undefined) seenXs.push(seen.x);
        return second.ownTank()?.alive === true && tankOf(server.world, SECOND_PLAYER)?.alive === true && seen?.x === respawnPoint.xUnits;
    });
    expect(respawned, "the destroyed tank respawns on the server and on its player");
    const slidXs = seenXs.filter(x => x > TARGET_X + SLIDE_MARGIN_UNITS && x < respawnPoint.xUnits - SLIDE_MARGIN_UNITS);
    expect(slidXs.length === NONE, `the other player sees the respawned tank jump to its spawn point without sliding (${slidXs.length} frames between)`);

    const config = server.world.resources.get(TanksConfig), nextArena = config.arenas[config.freeForAll.arenas[SECOND_ROUND]], spawnPoint = nextArena.spawnPoints[FIRST_SPAWN_POINT];
    setKills(server.world, FIRST_PLAYER, config.freeForAll.killsToWin);
    const winSeen = await session.runUntil(() => [first, second].every(player => winnerIn(player.world) === FIRST_PLAYER));
    expect(winSeen, "both players see the first player win the round");
    const mispredictionsBeforeNextRound = mispredictionsOf(first);
    const nextRound = await session.runUntil(() => first.world.resources.get(SceneLoader).active()?.path === nextArena.scene
        && isAtSpawnPoint(first.ownTank(), spawnPoint) && isAtSpawnPoint(tankOf(server.world, FIRST_PLAYER), spawnPoint));
    await session.run(SETTLE_TICKS);
    expect(nextRound && first.ownTank()?.kills === NO_KILLS, `the next round starts on ${nextArena.name} with the first player's tank at its spawn point and no kills`);
    expect(mispredictionsOf(first) === mispredictionsBeforeNextRound, `the first player predicts the next round's spawn without a misprediction (${mispredictionsBeforeNextRound} -> ${mispredictionsOf(first)})`);
    log(`first player prediction: ${mispredictionsOf(first)} mispredictions`);

    first.tap(Key.Escape);
    await session.run(ONE_TICK);
    const tickWhilePaused = first.world.resources.getOrCreate(PredictionTick).tick;
    await session.run(SETTLE_TICKS);
    const restart = pauseButtonIn(first.world, TanksMenuAction.RestartStage);
    expect(pauseButtonIn(first.world, TanksMenuAction.Resume) !== undefined && restart?.disabled === true && !first.world.resources.get(TanksState).paused
        && first.world.resources.getOrCreate(PredictionTick).tick > tickWhilePaused,
    "Esc online opens the pause menu without freezing the match, with RESTART STAGE disabled");
    first.tap(Key.Escape);
    await session.run(ONE_TICK);
    expect(pauseButtonIn(first.world, TanksMenuAction.Resume) === undefined, "Esc closes the online pause menu");

    second.client!.disconnect();
    const left = await session.runUntil(() => playerTanksIn(server.world).length === ONE_TANK && playerTanksIn(first.world).length === ONE_TANK);
    expect(left, "a player leaving removes its tank on the server and on the other player");
    const secondOnTitle = await session.runUntil(() => second.world.resources.get(SceneLoader).active()?.path === TITLE_SCENE_FILE && playerTanksIn(second.world).length === NONE);
    expect(secondOnTitle && second.world.resources.get(TanksState).phase === TanksPhase.Title, "the player who left returns to the title screen");
}

interface PauseButtonView {
    readonly disabled: boolean;
}

function pauseButtonIn(world: World, action: TanksMenuAction): PauseButtonView | undefined {
    let found: PauseButtonView | undefined;
    const query = new EntityQuery(world, [TanksMenuButton, UiInteractable]);
    query.stream({read: {button: TanksMenuButton, interactable: UiInteractable}}).forEach(({button, interactable}) => {
        if (button.action === action) found = {disabled: interactable.disabled};
    });
    query.dispose();
    return found;
}

async function checkCrossingShot(): Promise<void> {
    const network = new MemoryNetwork({seed: NETWORK_SEED, conditions: CONDITIONS});
    const server = await startServer(network);
    const session = new Session(network, server.world);
    const first = await startPlayer("crossing shooter", network), second = await startPlayer("crossing target", network);
    session.players.push(first, second);
    first.client!.connect(server.url);
    const firstJoined = await session.runUntil(() => first.ownTank()?.predicted === true);
    second.client!.connect(server.url);
    const joined = firstJoined && await session.runUntil(() => [first, second].every(player => playerTanksIn(player.world).length === TWO_TANKS && player.ownTank()?.predicted === true));
    expect(joined, "two players join a match for the crossing shot");
    const shellRadius = server.world.resources.get(TanksConfig).shell.radiusUnits, nearFaceX = CROSSING_TARGET_X - TANK_HALF_WIDTH_UNITS;
    const crossingTarget = tankOf(server.world, SECOND_PLAYER)!.entity;
    placeTank(server.world, FIRST_PLAYER, CROSSING_SHOOTER_X, CROSSING_ROW_Y, EAST);
    placeTank(server.world, SECOND_PLAYER, CROSSING_TARGET_X, CROSSING_START_Y, NORTH);
    const crossingPlaced = await session.runUntil(() => isVulnerableNow(server.world, crossingTarget) && [first, second].every(player => {
        const shooter = tankOf(player.world, FIRST_PLAYER), target = tankOf(player.world, SECOND_PLAYER);
        return shooter?.x === CROSSING_SHOOTER_X && shooter.y === CROSSING_ROW_Y && target?.x === CROSSING_TARGET_X && target.y === CROSSING_START_Y;
    }));
    await session.run(SETTLE_TICKS);
    second.hold([Key.W]);
    await session.runUntil(() => (tankOf(first.world, SECOND_PLAYER)?.y ?? CROSSING_START_Y) <= CROSSING_FIRE_Y);
    const mispredictionsBeforeCrossingShot = mispredictionsOf(first);
    first.hold([Key.Space]);
    await session.runUntil(() => countIn(first.world, Shell) > NONE);
    first.hold(NO_KEYS);
    const crossingShot = await watchShot(session, first, SECOND_PLAYER, shellRadius);
    second.hold(NO_KEYS);
    const crossingCredited = await session.runUntil(() => tankOf(first.world, FIRST_PLAYER)?.kills === ONE_KILL);
    const serverTarget = tankOf(server.world, SECOND_PLAYER);
    log(`shot across a driving tank: the shooter's shell reached the target at tick ${crossingShot.reachedTick}, stopped at ${crossingShot.stoppedTick}, drawn up to x ${crossingShot.maxDrawnX}; `
        + `the shooter saw the target at y ${crossingShot.targetYWhenStopped}, the server had it at y ${serverTarget?.y}`);
    expect(crossingPlaced && serverTarget?.alive === false && serverTarget.entity === crossingTarget && tankOf(server.world, FIRST_PLAYER)?.kills === ONE_KILL && crossingCredited,
        `a shell into a tank driving across its path destroys it on the server and credits the shooter (${tankOf(server.world, FIRST_PLAYER)?.kills} kills)`);
    expect(crossingShot.maxDrawnX <= nearFaceX + shellRadius, `the shooter never sees its shell past the driving target's near face (x ${crossingShot.maxDrawnX}, face ${nearFaceX})`);
    expect(stoppedOnReaching(crossingShot), `the shooter sees its shell stop on reaching the driving target (reached tick ${crossingShot.reachedTick}, stopped ${crossingShot.stoppedTick})`);
    expect(mispredictionsOf(first) === mispredictionsBeforeCrossingShot, `the shot at the driving tank costs the shooter no misprediction (${mispredictionsBeforeCrossingShot} -> ${mispredictionsOf(first)})`);

}

async function checkOffline(): Promise<void> {
    const player = await startSoloPlayer("offline player");
    const session = new Session(undefined, undefined);
    session.players.push(player);
    const sounds = new TankSoundLog();
    sounds.install(player.world);
    const config = player.world.resources.get(TanksConfig);
    const ready = await session.runUntil(() => player.ownTank() !== undefined && tanksIn(player.world).filter(tank => tank.owner === BOT_OWNER).length === firstStageOf(config).bots.length);
    expect(ready, `offline play spawns the player's tank and ${firstStageOf(config).bots.length} bots`);
    holdBotsStill(player.world);
    const target = botTanksIn(player.world)[FIRST_BOT].entity, shotRowY = soloSpawnPointsOf(config)[FIRST_SPAWN_POINT].yUnits;
    expect(isProtectedNow(player.world, target) && isProtectedNow(player.world, player.ownTank()!.entity), "freshly spawned tanks start under spawn protection");
    const firstSpawnProtectionOver = await session.runUntil(() => isVulnerableNow(player.world, target));
    placeTankEntity(player.world, target, BOT_TARGET_X, shotRowY, WEST);
    await session.run(ONE_TICK);

    player.hold([Key.Space]);
    const botHit = await session.runUntil(() => player.ownTank()?.kills === ONE_KILL);
    player.hold(NO_KEYS);
    expect(firstSpawnProtectionOver && botHit && tankWithEntity(player.world, target)?.alive === false, "a shell into the bot ahead destroys it and counts a kill once its spawn protection is over");
    await session.run(ONE_TICK);
    const shots = sounds.playsOf("fire.wav"), explosions = sounds.playsOf("tankExplosion.wav");
    expect(shots.length > NONE && shots.every(shot => shot.pan < CENTRE_PAN), `the player's shot plays the fire sound, panned left like the tank (${shots.map(shot => shot.pan.toFixed(2)).join(", ")})`);
    expect(explosions.length > NONE && explosions.every(explosion => explosion.gain > NONE), `the kill plays the explosion sound (${explosions.length} plays)`);
    const effectsAfterKill = passingEffectsIn(player.world);
    await session.run(EFFECTS_FADE_TICKS);
    const lingering = effectsAfterKill.filter(effect => player.world.entityManager.exists(effect));
    expect(effectsAfterKill.length > NONE && lingering.length === NONE, `the kill spawns explosion effects that are gone ${EFFECTS_FADE_TICKS} ticks later (${effectsAfterKill.length} -> ${lingering.length})`);
    const botBack = await session.runUntil(() => tanksIn(player.world).every(tank => tank.alive));
    expect(botBack, "the bot respawns");
    await session.run(ONE_TICK);
    expect(sounds.playsOf("respawn.wav").length > NONE, "the respawn plays the respawn sound");

    expect(isProtectedNow(player.world, target), "the respawned bot is under spawn protection");
    placeTankEntity(player.world, target, BOT_TARGET_X, shotRowY, WEST);
    await session.run(ONE_TICK);
    let passedThrough = false;
    player.hold([Key.Space]);
    await session.runUntil(() => countIn(player.world, Shell) > NONE);
    player.hold(NO_KEYS);
    await session.runUntil(() => {
        passedThrough ||= shellXsIn(player.world).some(x => x > BOT_TARGET_X + TANK_HALF_WIDTH_UNITS);
        return !isProtectedNow(player.world, target);
    });
    expect(passedThrough && tankWithEntity(player.world, target)?.alive === true && player.ownTank()?.kills === ONE_KILL,
        "a shell into the just-respawned bot passes through it and the bot survives its spawn protection");
    player.hold([Key.Space]);
    const protectedBotHit = await session.runUntil(() => player.ownTank()?.kills === TWO_KILLS);
    player.hold(NO_KEYS);
    expect(protectedBotHit && tankWithEntity(player.world, target)?.alive === false, "after its spawn protection the same shot destroys the respawned bot");

    placeTank(player.world, FIRST_PLAYER, PUSHER_X, CRATE_ROW_Y, EAST);
    await session.run(ONE_TICK);
    player.hold([Key.W]);
    await session.run(PUSH_TICKS);
    player.hold(NO_KEYS);
    const crates = crateXAt(player.world, CRATE_ROW_Y);
    expect(crates.length > NONE && crates[LOWEST_X] > PUSHED_CRATE_MIN_X, `driving into a crate pushes it (from x ${CRATE_START_X} to ${crates[LOWEST_X]})`);
    const engineLoops = sounds.playsOf("engine.wav"), engineVolume = config.sounds.engine.volume;
    expect(engineLoops.length === ONE_TANK && engineLoops[0].loop && sounds.gainsSetOn(engineLoops[0].voice).includes(engineVolume),
        `driving turns up the own tank's engine loop (${engineLoops.length} loops, gains ${engineLoops.map(loop => sounds.gainsSetOn(loop.voice).join(" ")).join(", ")})`);

    const crateHitPoints = firstCrateHitPointsAt(player.world, CRATE_ROW_Y), crateX = firstCrateXAt(player.world, CRATE_ROW_Y);
    placeTank(player.world, FIRST_PLAYER, PUSHER_X, CRATE_ROW_Y, EAST);
    await session.run(ONE_TICK);
    player.hold([Key.Space]);
    const crateShot = await session.runUntil(() => firstCrateHitPointsAt(player.world, CRATE_ROW_Y) === crateHitPoints - ONE_HIT_POINT);
    player.hold(NO_KEYS);
    await session.run(SETTLE_TICKS);
    const shotCrateX = firstCrateXAt(player.world, CRATE_ROW_Y);
    expect(crateShot && shotCrateX > crateX && countIn(player.world, Shell) === NONE,
        `a shell takes a hit point off the crate it hits and pushes it (${crateHitPoints} -> ${firstCrateHitPointsAt(player.world, CRATE_ROW_Y)} hit points, x ${crateX} -> ${shotCrateX})`);
    expect(sounds.playsOf("crateHit.wav").length > NONE, "the crate hit plays the crate sound");

    await session.runUntil(() => isVulnerableNow(player.world, target));
    placeTankEntity(player.world, target, BOT_TARGET_X, shotRowY, WEST);
    placeTank(player.world, FIRST_PLAYER, soloSpawnPointsOf(config)[FIRST_SPAWN_POINT].xUnits, soloSpawnPointsOf(config)[FIRST_SPAWN_POINT].yUnits, EAST);
    setKills(player.world, FIRST_PLAYER, firstStageOf(config).killsToWin - ONE_KILL);
    await session.run(ONE_TICK);
    player.hold([Key.Space]);
    const won = await session.runUntil(() => winnerIn(player.world) === FIRST_PLAYER);
    player.hold(NO_KEYS);
    expect(won, `the ${firstStageOf(config).killsToWin}th kill wins the round`);
    await session.run(ONE_TICK);
    expect(sounds.playsOf("roundWon.wav").length === ONE_ROUND && sounds.playsOf("roundLost.wav").length === NONE, "winning the round plays the win jingle");
    const state = player.world.resources.get(TanksState), secondStage = config.stages[SECOND_STAGE];
    const secondSpawnPoint = config.arenas[secondStage.arena].spawnPoints[FIRST_SPAWN_POINT];
    expect(state.phase === TanksPhase.StageClear, `winning the round clears the stage (${state.phase})`);
    const nextStage = await session.runUntil(() => state.phase === TanksPhase.Playing && state.stage === SECOND_STAGE && winnerIn(player.world) === NO_PLAYER
        && isAtSpawnPoint(player.ownTank(), secondSpawnPoint) && player.ownTank()?.kills === NO_KILLS && botTanksIn(player.world).length === secondStage.bots.length);
    expect(nextStage, `after the clear banner the second stage starts with a fresh round, the player's tank at its spawn point and ${secondStage.bots.length} bots`);
    const mostPlays = sounds.mostPlaysOfOneSoundInOneFrame();
    expect(mostPlays <= MAX_PLAYS_OF_ONE_SOUND_PER_FRAME && sounds.unmatchedPlayCount() === NONE, `no sound plays twice in one frame (at most ${mostPlays}) and every played clip is a tanks sound`);
}

async function checkOfflineBots(): Promise<void> {
    const player = await startSoloPlayer("player against bots");
    const session = new Session(undefined, undefined);
    session.players.push(player);
    const config = player.world.resources.get(TanksConfig);
    await session.runUntil(() => player.ownTank() !== undefined && botTanksIn(player.world).length === firstStageOf(config).bots.length);
    const botShells = new Set<Entity>();
    let farthestBotMove = NONE, playerDeaths = NONE, firstDeathTick = NO_TICK, playerWasAlive = true, botsWon = false;
    for (let tick = 0; tick < BOT_SESSION_TICKS; tick++) {
        await session.run(ONE_TICK);
        for (const shell of shellOwnersIn(player.world)) if (shell.owner === BOT_OWNER) botShells.add(shell.entity);
        for (const bot of botTanksIn(player.world)) farthestBotMove = Math.max(farthestBotMove, distanceToNearestPoint(bot.x, bot.y, firstStageOf(config).bots));
        const alive = player.ownTank()?.alive === true;
        if (playerWasAlive && !alive) {
            playerDeaths++;
            if (firstDeathTick === NO_TICK) firstDeathTick = tick;
        }
        playerWasAlive = alive;
        botsWon ||= winnerIn(player.world) === BOT_TEAM;
    }
    log(`bots over ${BOT_SESSION_TICKS / TICKS_PER_SECOND} s against an idle player: farthest move ${farthestBotMove.toFixed(1)} units, ${botShells.size} shells, `
        + `${playerDeaths} player deaths (first after ${(firstDeathTick / TICKS_PER_SECOND).toFixed(2)} s), bots won a round: ${botsWon}`);
    expect(farthestBotMove > BOT_MIN_MOVE_UNITS, `the bots drive (farthest ${farthestBotMove.toFixed(1)} units from a spawn point)`);
    expect(botShells.size > NONE, `the bots fire (${botShells.size} shells)`);
    expect(playerDeaths > NONE, `the bots destroy the idle player (${playerDeaths} times)`);
}

async function checkTankCollisions(): Promise<void> {
    const player = await startSoloPlayer("colliding player");
    const session = new Session(undefined, undefined);
    session.players.push(player);
    const config = player.world.resources.get(TanksConfig);
    await session.runUntil(() => player.ownTank() !== undefined && botTanksIn(player.world).length === firstStageOf(config).bots.length);
    holdBotsStill(player.world);
    const own = player.ownTank()!.entity, bot = botTanksIn(player.world)[FIRST_BOT].entity;
    placeTank(player.world, FIRST_PLAYER, HEAD_ON_PLAYER_X, DUEL_ROW_Y, EAST);
    placeTankEntity(player.world, bot, HEAD_ON_BOT_X, DUEL_ROW_Y, WEST);
    await session.run(ONE_TICK);
    pressForTank(player.world, bot, "forward", FULL_THROTTLE);
    player.hold([Key.W]);
    let overlappingTicks = NONE;
    for (let tick = 0; tick < HEAD_ON_TICKS; tick++) {
        await session.run(ONE_TICK);
        if (tanksOverlap(player.world, own, bot)) overlappingTicks++;
    }
    player.hold(NO_KEYS);
    pressForTank(player.world, bot, "forward", ACTION_NOT_HELD);
    const ownX = tankWithEntity(player.world, own)!.x, botX = tankWithEntity(player.world, bot)!.x;
    expect(overlappingTicks === NONE && botX - ownX === TANK_WIDTH_UNITS && ownX > HEAD_ON_PLAYER_X && botX < HEAD_ON_BOT_X,
        `two tanks driven into each other head-on stop touching and never overlap (${overlappingTicks} overlapping ticks, x ${ownX} and ${botX})`);

    const spawnPoint = soloSpawnPointsOf(config)[FIRST_SPAWN_POINT];
    placeTankEntity(player.world, bot, spawnPoint.xUnits, spawnPoint.yUnits, WEST);
    respawnNextTick(player.world, own);
    const respawnedOnBot = await session.runUntil(() => isAtSpawnPoint(player.ownTank(), spawnPoint) && tanksOverlap(player.world, own, bot));
    player.hold([Key.W]);
    await session.run(DRIVE_AWAY_TICKS);
    player.hold(NO_KEYS);
    const drivenAwayX = tankWithEntity(player.world, own)!.x;
    expect(respawnedOnBot && !tanksOverlap(player.world, own, bot) && drivenAwayX > spawnPoint.xUnits,
        `a tank respawned onto another drives away from it (x ${spawnPoint.xUnits} -> ${drivenAwayX})`);
}

async function checkBotStyles(): Promise<void> {
    const player = await startSoloPlayer("player against bot styles");
    const session = new Session(undefined, undefined);
    session.players.push(player);
    const config = player.world.resources.get(TanksConfig), styles = config.bot.styles;
    for (const style of styles) style.aimHoldMs = NEVER_AIMS_MS;
    await session.runUntil(() => player.ownTank() !== undefined && botsIn(player.world).length === firstStageOf(config).bots.length);
    const own = player.ownTank()!.entity, spawnedBots = botsIn(player.world);
    const tints = spawnedBots.map(bot => tankTintOf(config, NO_PLAYER, bot.style)), styleTints = styles.map((_, style) => tankTintOf(config, NO_PLAYER, style));
    const stylesMatchPoints = spawnedBots.every(bot => bot.style === firstStageOf(config).bots.find(point => point.xUnits === bot.x && point.yUnits === bot.y)?.style);
    expect(stylesMatchPoints && new Set(tints).size === new Set(spawnedBots.map(bot => bot.style)).size && new Set(styleTints).size === styles.length && !styleTints.includes(playerTintOf(config, FIRST_PLAYER)),
        `each bot carries the style of its spawn point and every style draws in its own tint (${styleTints.map(tint => tint.toString(16)).join(", ")})`);

    removeInteriorWalls(player.world);
    await session.runUntil(() => isVulnerableNow(player.world, own));
    const target = tankWithEntity(player.world, own)!;
    const settledDistances = new Map<number, number[]>(), approachOffsets = new Map<number, number[]>();
    for (let tick = 0; tick < STYLE_SETTLE_TICKS; tick++) {
        await session.run(ONE_TICK);
        for (const bot of botsIn(player.world)) {
            const dx = target.x - bot.x, dy = target.y - bot.y, distance = Math.hypot(dx, dy);
            if (tick >= STYLE_SETTLE_TICKS - SETTLED_SAMPLE_TICKS) appended(settledDistances, bot.style, distance);
            if (bot.sight === BotSight.Clear && !bot.wandering && bot.forward > ACTION_NOT_HELD && distance > styles[bot.style].engageRangeUnits)
                appended(approachOffsets, bot.style, Math.abs(signedHeadingOffset(bot.heading, headingToward(dx, dy))));
        }
    }
    const nearestSniper = Math.min(...settledDistances.get(SNIPER)!), farthestRusher = Math.max(...settledDistances.get(RUSHER)!);
    expect(nearestSniper > farthestRusher,
        `in an open arena, against a stationary player the sniper settles farther out than the rusher (sniper at least ${nearestSniper.toFixed(1)}, rusher at most ${farthestRusher.toFixed(1)} units)`);
    const flankerOffset = meanOf(approachOffsets.get(FLANKER) ?? []), rusherOffset = meanOf(approachOffsets.get(RUSHER) ?? []);
    expect(flankerOffset - rusherOffset > styles[FLANKER].flankDirections * HALF,
        `in an open arena the flanker closes in at an angle and the rusher head-on (mean heading off the bearing ${flankerOffset.toFixed(2)} vs ${rusherOffset.toFixed(2)} directions)`);

    const rusher = botOfStyle(player.world, RUSHER).entity, flanker = botOfStyle(player.world, FLANKER).entity;
    stopBotsExcept(player.world, SNIPER);
    placeTankEntity(player.world, rusher, firstStageOf(config).bots[FIRST_BOT_POINT].xUnits, firstStageOf(config).bots[FIRST_BOT_POINT].yUnits, EAST);
    placeTankEntity(player.world, flanker, firstStageOf(config).bots[SECOND_BOT_POINT].xUnits, firstStageOf(config).bots[SECOND_BOT_POINT].yUnits, EAST);
    placeTank(player.world, FIRST_PLAYER, APPROACH_START_X, DUEL_ROW_Y, EAST);
    const sniper = botOfStyle(player.world, SNIPER).entity;
    placeTankEntity(player.world, sniper, SNIPER_START_X, DUEL_ROW_Y, WEST);
    giveFreshBotBrain(player.world, sniper, SNIPER);
    await session.run(SETTLE_TICKS);
    const sniperStartX = botOfStyle(player.world, SNIPER).x;
    let reversedFacingPlayer = false;
    player.hold([Key.W]);
    for (let tick = 0; tick < RETREAT_WATCH_TICKS; tick++) {
        await session.run(ONE_TICK);
        const sniper = botOfStyle(player.world, SNIPER);
        reversedFacingPlayer ||= sniper.back > ACTION_NOT_HELD && Math.abs(signedHeadingOffset(sniper.heading, WEST)) <= config.bot.driveFacingDirections;
    }
    player.hold(NO_KEYS);
    const sniperEndX = botOfStyle(player.world, SNIPER).x;
    expect(reversedFacingPlayer && sniperEndX - sniperStartX > MIN_RETREAT_UNITS,
        `the sniper reverses away while still facing the player driving up to it (x ${sniperStartX} -> ${sniperEndX})`);
}

async function checkSpawnShield(): Promise<void> {
    const player = await startSoloPlayer("player firing under its spawn shield");
    const session = new Session(undefined, undefined);
    session.players.push(player);
    const config = player.world.resources.get(TanksConfig), shellRadius = config.shell.radiusUnits;
    await session.runUntil(() => player.ownTank() !== undefined && botTanksIn(player.world).length === firstStageOf(config).bots.length);
    holdBotsStill(player.world);
    const own = player.ownTank()!.entity, bot = botTanksIn(player.world)[FIRST_BOT].entity;
    const respawned = (entity: Entity, protectedBeforeTick: number): boolean => {
        const tank = tankWithEntity(player.world, entity);
        return tank?.alive === true && tank.protectedUntilTick > protectedBeforeTick;
    };
    const ownProtectedBefore = tankWithEntity(player.world, own)!.protectedUntilTick, botProtectedBefore = tankWithEntity(player.world, bot)!.protectedUntilTick;
    respawnNextTick(player.world, own);
    respawnNextTick(player.world, bot);
    await session.runUntil(() => respawned(own, ownProtectedBefore) && respawned(bot, botProtectedBefore));
    const spawnTick = player.world.resources.getOrCreate(PredictionTick).tick, protectionEndTick = player.ownTank()!.protectedUntilTick;
    const botShieldTicks = tankWithEntity(player.world, bot)!.protectedUntilTick - spawnTick;
    placeTank(player.world, FIRST_PLAYER, FIRING_TARGET_X, DUEL_ROW_Y, EAST);
    placeTankEntity(player.world, bot, FIRING_BOT_X, DUEL_ROW_Y, EAST);
    player.hold([Key.Space]);
    const fired = await session.runUntil(() => countIn(player.world, Shell) > NONE);
    player.hold(NO_KEYS);
    const protectedAfterFiring = isProtectedNow(player.world, own);
    pressForTank(player.world, bot, "fire", FULL_THROTTLE);
    await session.run(ONE_TICK);
    const botProtectedAfterFiring = isProtectedNow(player.world, bot);
    let shieldedContacts = NONE;
    const hit = await session.runUntil(() => {
        const target = player.ownTank();
        if (target === undefined || !target.alive) return true;
        if (isProtectedNow(player.world, own) && shellsIn(player.world).some(shell => !shell.expired && shellTouchesTank(shell, target, shellRadius))) shieldedContacts++;
        return false;
    });
    pressForTank(player.world, bot, "fire", ACTION_NOT_HELD);
    const hitTick = player.world.resources.getOrCreate(PredictionTick).tick, shieldTicks = protectionEndTick - spawnTick;
    expect(shieldTicks >= ticksOf(player.world, config.tank.spawnProtectionMs) - ONE_TICK, `a respawned player tank is shielded for ${config.tank.spawnProtectionMs} ms (${shieldTicks} ticks)`);
    expect(botShieldTicks <= ticksOf(player.world, config.tank.botSpawnProtectionMs) && botShieldTicks < shieldTicks,
        `a respawned bot is protected for ${config.tank.botSpawnProtectionMs} ms, less than a player (${botShieldTicks} ticks)`);
    expect(fired && protectedAfterFiring, "a just-spawned player tank that fires keeps its spawn shield");
    expect(!botProtectedAfterFiring, "a just-spawned bot that fires loses its spawn protection");
    expect(shieldedContacts > NONE && hit && hitTick >= protectionEndTick,
        `shells pass through the shielded player tank without damage (${shieldedContacts} ticks of contact) and destroy it once the shield ends (hit at tick ${hitTick}, shield to ${protectionEndTick})`);
}

async function main(): Promise<void> {
    await checkMatch();
    await checkOffline();
    await checkOfflineBots();
    await checkBotStyles();
    await checkTankCollisions();
    await checkSpawnShield();
    await checkCrossingShot();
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
