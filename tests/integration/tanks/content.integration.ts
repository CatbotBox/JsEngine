import {App, commandBufferOf, EntityQuery} from "../../../src/engine/core";
import type {DebugWorld, Entity, World} from "../../../src/engine/core";
import {Input, Key, NO_MODIFIERS} from "../../../src/engine/input";
import {ACTION_NOT_HELD, ActionInput, NetworkClient, NetworkClientState, NetworkStats, PredictedGhost, PredictionTick, writeActionInputValue} from "../../../src/engine/network";
import {AABBCollider} from "../../../src/engine/physics";
import {Sprite} from "../../../src/engine/rendering/2d";
import {LocalPosition} from "../../../src/engine/translation";
import {consoleOverride} from "../../../src/engine/debugging";
import {originalConsole} from "../../../src/engine/debugging/originalConsole";
import {MemoryNetwork} from "../../../src/engine/testing/memoryNetwork";
import type {MemoryNetworkConditions} from "../../../src/engine/testing/memoryNetwork";
import {MemoryTerminal} from "../../../src/engine/testing/memoryPlatform";
import {AnsiCellPresenter} from "../../../src/hosts/terminal";
import {TerminalScreen} from "../../support/terminalScreen";
import {startCellsDemo, TANKS_PROJECT} from "../../support/demoProjects";
import {pendingWorkSettled} from "../../support/demoFrameHashScripts";
import {projectPlatform, TanksDriver} from "../../support/tanks/tanksDriver";
import {TankSoundLog} from "../../support/tanks/tankSoundLog";
import {insertSaveData} from "../../support/tanks/tanksSaves";
import {startTanksServer} from "../../support/tanks/tanksServer";
import {ServerMode, TanksConfig, TankShapeKind, TanksPhase} from "../../../demo/tanks/generated/config";
import type {PowerUpKind, PowerUpsConfig, StageConfig} from "../../../demo/tanks/generated/config";
import {projectInputActionsOf} from "../../../demo/tanks/generated/inputActions";
import {ArenaBlocks, NO_BLOCK} from "../../../demo/tanks/scripts/arenaBlocks";
import {BOT_OWNER, BOT_TEAM, Crate, isAlive, NO_PLAYER, Pickup, POWER_UP_OVER, Shell, Tank, UNPROTECTED} from "../../../demo/tanks/scripts/components";
import {TankBot} from "../../../demo/tanks/scripts/bots/tankBot";
import {botWakeTickOf, spawnBotTank} from "../../../demo/tanks/scripts/bots/botSpawns";
import {dropPickup, NO_DROP, pickupDropOf} from "../../../demo/tanks/scripts/powerUps/pickupDrops";
import {HeldTicks} from "../../../demo/tanks/scripts/flow/heldTicks";
import {TankImages} from "../../../demo/tanks/scripts/look/tankImages";
import {tankTintOf} from "../../../demo/tanks/scripts/look/playerTints";
import {directionIndexOf} from "../../../demo/tanks/scripts/directions";
import {runRequestsOf} from "../../../demo/tanks/scripts/flow/runTransitions";

const NETWORK_SEED = 20261211;
const TICKS_PER_SECOND = 60;
const TICK_MS = 1000 / TICKS_PER_SECOND;
const TERMINAL_SIZE = {columns: 80, rows: 24};
const CONDITIONS: MemoryNetworkConditions = {oneWayLatencyMs: 40, jitterMs: 8, lossFraction: 0, retransmitDelayMs: 0};
const SETTLE_FRAMES = 5;
const SETTLE_TICKS = TICKS_PER_SECOND;
const MAX_FRAMES = 10 * TICKS_PER_SECOND;
const NONE = 0;
const NO_BOTS = 0;
const ONE = 1;
const SIDES = 2;
const FIRST = 0;
const FIRST_PLAYER = 1;
const EAST = 0;
const WEST = 8;
const NORTH = 12;
const LANE_Y = -17;
const SHOOTER_X = -30;
const TARGET_X = -12;
const PICKUP_AHEAD_UNITS = 7;
const CRATE_ROW_Y = 0;
const CRATE_SEARCH_UNITS = 3;
const FAR_CRATE_X = -28;
const NEAR_CRATE_X = -10;
const CRATE_SHOOTER_OFFSET_UNITS = 7;
const BOUNCE_SHOT_X = -32;
const BOUNCE_SHOT_Y = 0;
const LONG_SHELL_LIFETIME_MS = 8000;
const SHORT_POWER_UP_MS = 1500;
const LONG_POWER_UP_MS = 6000;
const FIRST_TEST_SERIAL = 1000;
const DROP_SAMPLES = 4000;
const FIRST_SAMPLE_CRATE_KEY = 1;
const TEST_BOT_NOISE_KEY = 0;
const SAMPLE_TICK_STRIDE = 7;
const DROP_CHANCE_TOLERANCE = 0.03;
const PERCENT = 100;
const ALWAYS_DROPS = 1;
const NEVER_DROPS = 0;
const DRIVE_TICKS = 30;
const SPEED_TOLERANCE_FRACTION = 0.1;
const DEADLINE_SLACK_TICKS = 2;
const PAUSE_FRAMES = 2 * TICKS_PER_SECOND;
const RESUME_FRAMES = 2;
const FLASH_FADE_FRAMES = 15;
const SHOT_WINDOW_TICKS = 2 * TICKS_PER_SECOND;
const RAPID_SHOT_GAIN = 2;
const PICKUP_POSITION_TOLERANCE_UNITS = 0.5;
const BOT_FETCH_OFFSET_UNITS = 9;
const STANDARD_HALF_EXTENT_UNITS = 2.5;
const BOTTOM_ROW = TERMINAL_SIZE.rows - 2;
const TOP_ROW = 0;
const FIRST_STAGE_NUMBER = 1;
const RAPID = "RAPID";
const BOUNCE = "BOUNCE";
const SHIELD = "SHIELD";
const HEAVY_STYLE = "heavy";
const NEW_ARENAS: readonly string[] = ["BUNKERS", "TRENCHES"];
const PICKUP_SOUND = "powerUpPickup.wav";
const EXPIRE_SOUND = "powerUpExpire.wav";
const ARMOR_HIT_SOUND = "armorHit.wav";
const CONTROLS_HINT = "Esc pause";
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
    readonly entity: Entity;
    readonly player: number;
    readonly botStyle: number;
    readonly kind: number;
    readonly x: number;
    readonly y: number;
    readonly halfX: number;
    readonly halfY: number;
    readonly kills: number;
    readonly alive: boolean;
    readonly hitPoints: number;
    readonly powerUp: number;
    readonly powerUpUntilTick: number;
    readonly nextFireTick: number;
    readonly predicted: boolean;
}

function tanksIn(world: World): TankView[] {
    const tanks: TankView[] = [];
    const query = new EntityQuery(world, [Tank, LocalPosition, AABBCollider]);
    query.stream({read: {tank: Tank, position: LocalPosition, collider: AABBCollider}, optional: {predicted: PredictedGhost}}, {includeEntity: true}).forEach(({entity, tank, position, collider, predicted}) => tanks.push({
        entity, player: tank.playerNumber, botStyle: tank.botStyle, kind: tank.kind, x: position.x, y: position.y, halfX: collider.halfExtentX, halfY: collider.halfExtentY,
        kills: tank.kills, alive: isAlive(tank), hitPoints: tank.hitPoints, powerUp: tank.powerUp, powerUpUntilTick: tank.powerUpUntilTick, nextFireTick: tank.nextFireTick,
        predicted: predicted !== undefined,
    }));
    query.dispose();
    return tanks;
}

function ownTankIn(world: World): TankView | undefined {
    return tanksIn(world).find(tank => tank.player === FIRST_PLAYER);
}

function botTanksIn(world: World): TankView[] {
    return tanksIn(world).filter(tank => tank.player === NO_PLAYER);
}

function tankWithEntity(world: World, entity: Entity): TankView | undefined {
    return tanksIn(world).find(tank => tank.entity === entity);
}

function placeUnprotected(world: World, entity: Entity, x: number, y: number, heading: number): void {
    const query = new EntityQuery(world, [Tank, LocalPosition]);
    query.stream({write: {tank: Tank, position: LocalPosition}}, {includeEntity: true}).forEach(({entity: candidate, tank, position}) => {
        if (candidate !== entity) return;
        position.x = x;
        position.y = y;
        tank.heading = heading;
        tank.protectedUntilTick = UNPROTECTED;
    });
    query.dispose();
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

function pressFire(world: World, entity: Entity, value: number): void {
    const actions = projectInputActionsOf(world);
    const query = new EntityQuery(world, [Tank, ActionInput]);
    query.stream({write: {input: ActionInput}}, {includeEntity: true}).forEach(({entity: candidate, input}) => {
        if (candidate === entity) writeActionInputValue(input, actions.fire, value);
    });
    query.dispose();
}

function parkBotsOnTheirSpawnPoints(world: World): void {
    const query = new EntityQuery(world, [Tank, LocalPosition]);
    query.stream({write: {tank: Tank, position: LocalPosition}}).forEach(({tank, position}) => {
        if (tank.playerNumber !== NO_PLAYER) return;
        position.x = tank.spawnXUnits;
        position.y = tank.spawnYUnits;
        tank.heading = tank.spawnHeading;
    });
    query.dispose();
}

interface PickupView {
    readonly entity: Entity;
    readonly kind: number;
    readonly expiryTick: number;
    readonly x: number;
    readonly y: number;
    readonly opacity: number;
}

function pickupsIn(world: World, includeDisabled: boolean): PickupView[] {
    const pickups: PickupView[] = [];
    const query = new EntityQuery(world, [Pickup, LocalPosition, Sprite]);
    query.stream({read: {pickup: Pickup, position: LocalPosition, sprite: Sprite}}, {includeEntity: true, includeDisabled}).forEach(({entity, pickup, position, sprite}) => pickups.push({
        entity, kind: pickup.kind, expiryTick: pickup.expiryTick, x: position.x, y: position.y, opacity: sprite.opacity,
    }));
    query.dispose();
    return pickups;
}

function allPickupsIn(world: World): PickupView[] {
    return pickupsIn(world, true);
}

function shownPickupsIn(world: World): PickupView[] {
    return pickupsIn(world, false);
}

interface ShellView {
    readonly entity: Entity;
    readonly wallHits: number;
    readonly wallBounces: number;
}

function shellsIn(world: World): ShellView[] {
    const shells: ShellView[] = [];
    const query = new EntityQuery(world, [Shell]);
    query.stream({read: {shell: Shell}}, {includeEntity: true}).forEach(({entity, shell}) => shells.push({entity, wallHits: shell.wallHits, wallBounces: shell.wallBounces}));
    query.dispose();
    return shells;
}

interface CrateView {
    readonly entity: Entity;
    readonly noiseKey: number;
    readonly x: number;
    readonly y: number;
}

function crateOnOneHitPointNear(world: World, x: number, y: number): CrateView | undefined {
    let found: CrateView | undefined;
    const query = new EntityQuery(world, [Crate, LocalPosition]);
    query.stream({read: {position: LocalPosition}, write: {crate: Crate}}, {includeEntity: true}).forEach(({entity, position, crate}) => {
        if (found !== undefined || Math.hypot(position.x - x, position.y - y) > CRATE_SEARCH_UNITS) return;
        crate.hitPoints = ONE;
        found = {entity, noiseKey: crate.noiseKey, x: position.x, y: position.y};
    });
    query.dispose();
    return found;
}

function heldTicksIn(world: World): number {
    return world.resources.tryGet(HeldTicks)?.count ?? NONE;
}

function powerUpIndexOf(config: TanksConfig, name: string): number {
    return config.powerUps.kinds.findIndex(kind => kind.name === name);
}

function heavyStyleOf(config: TanksConfig): number {
    return config.bot.styles.findIndex(style => style.name === HEAVY_STYLE);
}

function ticksFor(ms: number): number {
    return Math.max(ONE, Math.round(ms / TICK_MS));
}

let nextTestSerial = FIRST_TEST_SERIAL;

function dropTestPickup(world: World, kind: number, x: number, y: number): void {
    dropPickup(world, commandBufferOf(world), kind, nextTestSerial++, x, y);
}

interface SoloGame {
    readonly world: DebugWorld;
    readonly driver: TanksDriver;
    readonly sounds: TankSoundLog;
    readonly config: TanksConfig;
}

async function startSolo(): Promise<SoloGame> {
    const terminal = new MemoryTerminal(TERMINAL_SIZE), world = new App({platform: projectPlatform()}).createDebugWorld();
    await insertSaveData(world);
    await startCellsDemo(world, new AnsiCellPresenter(terminal), TANKS_PROJECT);
    const sounds = new TankSoundLog();
    sounds.install(world);
    const driver = new TanksDriver(world, terminal, new TerminalScreen(TERMINAL_SIZE.columns, TERMINAL_SIZE.rows));
    await driver.step(SETTLE_FRAMES);
    driver.tap(Key.Enter);
    const started = await driver.runUntil(() => driver.state.phase === TanksPhase.Playing && ownTankIn(world) !== undefined && driver.bots().length > NONE, MAX_FRAMES);
    expect(started, "PLAY starts the first stage");
    holdBotsStill(world);
    return {world, driver, sounds, config: driver.config};
}

function checkDropChanceIsSeeded(config: TanksConfig): void {
    log("--- crate drops follow a seeded chance");
    const powerUps = config.powerUps, reseeded: PowerUpsConfig = {...powerUps, randomSeed: powerUps.randomSeed + ONE};
    let drops = NONE, repeatable = true, differences = NONE;
    const kindsSeen = new Set<number>();
    for (let crateKey = FIRST_SAMPLE_CRATE_KEY; crateKey < FIRST_SAMPLE_CRATE_KEY + DROP_SAMPLES; crateKey++) {
        const tick = crateKey * SAMPLE_TICK_STRIDE, kind = pickupDropOf(powerUps, crateKey, tick);
        repeatable &&= pickupDropOf(powerUps, crateKey, tick) === kind;
        if (pickupDropOf(reseeded, crateKey, tick) !== kind) differences++;
        if (kind === NO_DROP) continue;
        drops++;
        kindsSeen.add(kind);
    }
    const fraction = drops / DROP_SAMPLES;
    expect(repeatable && Math.abs(fraction - powerUps.dropChance) < DROP_CHANCE_TOLERANCE && kindsSeen.size === powerUps.kinds.length,
        `the same crate and tick always roll the same drop, ${(fraction * PERCENT).toFixed(1)}% of ${DROP_SAMPLES} crates drop (chance ${powerUps.dropChance}) and every kind turns up`);
    expect(differences > NONE, `another seed rolls other drops (${differences} of ${DROP_SAMPLES} differ)`);
}

async function breakCrate(game: SoloGame, crateX: number): Promise<CrateView | undefined> {
    const {world, driver} = game, own = ownTankIn(world)!.entity, crate = crateOnOneHitPointNear(world, crateX, CRATE_ROW_Y);
    if (crate === undefined) return undefined;
    placeUnprotected(world, own, crate.x - CRATE_SHOOTER_OFFSET_UNITS, crate.y, EAST);
    await driver.step();
    driver.hold([Key.Space]);
    await driver.runUntil(() => !world.entityManager.exists(crate.entity), MAX_FRAMES);
    driver.hold(NO_KEYS);
    await driver.step();
    return crate;
}

async function checkCrateDrops(game: SoloGame): Promise<void> {
    log("--- a broken crate drops a pickup that blinks out after a while");
    const {world, driver, config} = game, powerUps = config.powerUps, dropChance = powerUps.dropChance;
    powerUps.dropChance = ALWAYS_DROPS;
    const crate = await breakCrate(game, FAR_CRATE_X), dropped = allPickupsIn(world), pickup = dropped[FIRST];
    const lifetimeTicks = ticksFor(powerUps.lifetimeMs), brokeAtTick = pickup === undefined ? NONE : pickup.expiryTick - lifetimeTicks;
    expect(crate !== undefined && dropped.length === ONE && Math.hypot(pickup.x - crate.x, pickup.y - crate.y) < PICKUP_POSITION_TOLERANCE_UNITS,
        `with a drop chance of ${ALWAYS_DROPS} the broken crate leaves one pickup where it stood (${dropped.length} pickups)`);
    expect(crate !== undefined && pickup !== undefined && pickup.kind === pickupDropOf(powerUps, crate.noiseKey, brokeAtTick - heldTicksIn(world)),
        `the pickup's kind is the seeded roll for that crate and tick (${powerUps.kinds[pickup?.kind ?? FIRST]?.name})`);
    let blinked = false;
    const expired = await driver.runUntil(() => {
        blinked ||= allPickupsIn(world).some(seen => seen.opacity === config.feel.blinkOpacity);
        return allPickupsIn(world).length === NONE;
    }, lifetimeTicks + SETTLE_TICKS);
    expect(expired && blinked && driver.tick() >= (pickup?.expiryTick ?? NONE), `an untouched pickup blinks before it expires and is gone after ${powerUps.lifetimeMs} ms`);
    powerUps.dropChance = NEVER_DROPS;
    const second = await breakCrate(game, NEAR_CRATE_X);
    await driver.step(SETTLE_FRAMES);
    expect(second !== undefined && !world.entityManager.exists(second.entity) && allPickupsIn(world).length === NONE, `with a drop chance of ${NEVER_DROPS} a broken crate drops nothing`);
    powerUps.dropChance = dropChance;
}

async function collect(game: SoloGame, kind: number): Promise<boolean> {
    const {world, driver} = game, own = ownTankIn(world)!.entity;
    placeUnprotected(world, own, SHOOTER_X, LANE_Y, EAST);
    dropTestPickup(world, kind, SHOOTER_X + PICKUP_AHEAD_UNITS, LANE_Y);
    await driver.step();
    driver.hold([Key.W]);
    const collected = await driver.runUntil(() => ownTankIn(world)!.powerUpUntilTick > driver.tick(), MAX_FRAMES);
    driver.hold(NO_KEYS);
    await driver.step();
    return collected && ownTankIn(world)?.powerUp === kind;
}

async function fireOnce(game: SoloGame): Promise<ShellView[]> {
    const {world, driver} = game, before = new Set(shellsIn(world).map(shell => shell.entity));
    driver.hold([Key.Space]);
    await driver.runUntil(() => shellsIn(world).some(shell => !before.has(shell.entity)), MAX_FRAMES);
    driver.hold(NO_KEYS);
    return shellsIn(world).filter(shell => !before.has(shell.entity));
}

async function noShellsLeft(game: SoloGame): Promise<void> {
    await game.driver.runUntil(() => shellsIn(game.world).length === NONE, MAX_FRAMES);
}

async function drivenDistance(game: SoloGame): Promise<number> {
    const {world, driver} = game, own = ownTankIn(world)!.entity;
    placeUnprotected(world, own, SHOOTER_X, LANE_Y, EAST);
    await driver.step();
    driver.hold([Key.W]);
    await driver.step(DRIVE_TICKS);
    driver.hold(NO_KEYS);
    await driver.step();
    return ownTankIn(world)!.x - SHOOTER_X;
}

async function checkEffect(game: SoloGame, kind: PowerUpKind, baseDistance: number): Promise<void> {
    const {world, driver, config} = game;
    if (kind.fireCooldownMultiplier !== ONE) {
        const fired = await fireOnce(game), cooldown = ownTankIn(world)!.nextFireTick - driver.tick(), expected = ticksFor(config.tank.fireCooldownMs * kind.fireCooldownMultiplier);
        expect(fired.length > NONE && cooldown === expected, `${kind.name} cuts the fire cooldown to ${expected} ticks (${cooldown})`);
    }
    if (kind.spreadShells > NONE) {
        const fired = await fireOnce(game), expected = ONE + SIDES * kind.spreadShells;
        expect(fired.length === expected, `${kind.name} fires ${expected} shells at once (${fired.length})`);
    }
    if (kind.extraWallBounces > NONE) {
        const fired = await fireOnce(game), expected = config.shell.wallBounces + kind.extraWallBounces;
        expect(fired.length > NONE && fired.every(shell => shell.wallBounces === expected), `${kind.name} shells may bounce ${expected} times (${fired.map(shell => shell.wallBounces).join(", ")})`);
    }
    if (kind.moveSpeedMultiplier !== ONE) {
        const distance = await drivenDistance(game), expected = baseDistance * kind.moveSpeedMultiplier;
        expect(Math.abs(distance - expected) <= expected * SPEED_TOLERANCE_FRACTION,
            `${kind.name} drives ${kind.moveSpeedMultiplier}x as far (${distance.toFixed(2)} vs ${baseDistance.toFixed(2)} units in ${DRIVE_TICKS} ticks)`);
    }
}

async function checkEachPowerUp(game: SoloGame): Promise<void> {
    log("--- every power-up applies on pickup and wears off");
    const {world, driver, sounds, config} = game, kinds = config.powerUps.kinds;
    for (const kind of kinds) kind.durationMs = SHORT_POWER_UP_MS;
    const baseDistance = await drivenDistance(game), durationTicks = ticksFor(SHORT_POWER_UP_MS);
    for (let index = 0; index < kinds.length; index++) {
        const kind = kinds[index];
        await noShellsLeft(game);
        const pickupsHeard = sounds.playsOf(PICKUP_SOUND).length, expiriesHeard = sounds.playsOf(EXPIRE_SOUND).length;
        const collected = await collect(game, index), ticksLeft = ownTankIn(world)!.powerUpUntilTick - driver.tick();
        await driver.step();
        const bottom = driver.screenRow(BOTTOM_ROW);
        expect(collected && allPickupsIn(world).length === NONE && ticksLeft <= durationTicks && ticksLeft > durationTicks - SETTLE_FRAMES,
            `driving over a ${kind.name} pickup takes it and starts ${SHORT_POWER_UP_MS} ms of ${kind.name} (${ticksLeft} ticks left)`);
        expect(sounds.playsOf(PICKUP_SOUND).length > pickupsHeard, `taking ${kind.name} plays the pickup sound`);
        expect(bottom.includes(kind.name) && bottom.includes(config.powerUps.hudBarFull) && !bottom.includes(CONTROLS_HINT) && bottom.trimEnd().length <= TERMINAL_SIZE.columns,
            `the 80x24 HUD shows ${kind.name} with its time left in place of the controls: "${bottom.trim()}"`);
        await checkEffect(game, kind, baseDistance);
        const wornOff = await driver.runUntil(() => ownTankIn(world)!.powerUpUntilTick <= driver.tick(), durationTicks + SETTLE_TICKS);
        await driver.step(SETTLE_FRAMES);
        expect(wornOff && driver.screenRow(BOTTOM_ROW).includes(CONTROLS_HINT) && sounds.playsOf(EXPIRE_SOUND).length > expiriesHeard,
            `${kind.name} wears off with the expire sound and the controls come back`);
    }
    for (const kind of kinds) kind.durationMs = LONG_POWER_UP_MS;
}

async function checkShield(game: SoloGame): Promise<void> {
    log("--- SHIELD absorbs exactly one hit");
    const {world, driver, sounds, config} = game;
    await noShellsLeft(game);
    const shielded = await collect(game, powerUpIndexOf(config, SHIELD)), own = ownTankIn(world)!.entity, bot = botTanksIn(world)[FIRST].entity;
    placeUnprotected(world, own, TARGET_X, LANE_Y, WEST);
    placeUnprotected(world, bot, SHOOTER_X, LANE_Y, EAST);
    await driver.step();
    const expiriesHeard = sounds.playsOf(EXPIRE_SOUND).length, botKills = tankWithEntity(world, bot)!.kills;
    pressFire(world, bot, ONE);
    await driver.runUntil(() => shellsIn(world).length > NONE, MAX_FRAMES);
    pressFire(world, bot, ACTION_NOT_HELD);
    await noShellsLeft(game);
    await driver.step();
    const afterFirst = ownTankIn(world)!;
    expect(shielded && afterFirst.alive && afterFirst.hitPoints === ONE && afterFirst.powerUpUntilTick === POWER_UP_OVER && tankWithEntity(world, bot)!.kills === botKills,
        "the shield takes the first shell: the tank lives on its one hit point, the shield is gone and the shooter scores nothing");
    expect(sounds.playsOf(EXPIRE_SOUND).length > expiriesHeard, "the broken shield plays the expire sound");
    pressFire(world, bot, ONE);
    const destroyed = await driver.runUntil(() => ownTankIn(world)?.alive === false, MAX_FRAMES);
    pressFire(world, bot, ACTION_NOT_HELD);
    expect(destroyed && tankWithEntity(world, bot)!.kills === botKills + ONE, "the second shell destroys the tank and credits the shooter");
    await driver.runUntil(() => ownTankIn(world)?.alive === true, MAX_FRAMES);
    await noShellsLeft(game);
    parkBotsOnTheirSpawnPoints(world);
}

async function longestBounceRun(game: SoloGame): Promise<number> {
    const {world, driver} = game, own = ownTankIn(world)!.entity;
    placeUnprotected(world, own, BOUNCE_SHOT_X, BOUNCE_SHOT_Y, NORTH);
    await driver.step();
    const fired = new Set((await fireOnce(game)).map(shell => shell.entity));
    let mostWallHits = NONE;
    await driver.runUntil(() => {
        for (const shell of shellsIn(world)) if (fired.has(shell.entity)) mostWallHits = Math.max(mostWallHits, shell.wallHits);
        return !shellsIn(world).some(shell => fired.has(shell.entity));
    }, ticksFor(LONG_SHELL_LIFETIME_MS) + SETTLE_TICKS);
    return mostWallHits;
}

async function checkBounce(game: SoloGame): Promise<void> {
    log("--- BOUNCE shells bank off more walls");
    const {config} = game, bounce = powerUpIndexOf(config, BOUNCE), base = config.shell.wallBounces, lifetimeMs = config.shell.lifetimeMs;
    config.shell.lifetimeMs = LONG_SHELL_LIFETIME_MS;
    await noShellsLeft(game);
    const plainRun = await longestBounceRun(game);
    const collected = await collect(game, bounce);
    const bouncyRun = await longestBounceRun(game), extra = config.powerUps.kinds[bounce].extraWallBounces;
    config.shell.lifetimeMs = lifetimeMs;
    expect(plainRun === base && collected && bouncyRun === base + extra,
        `a plain shell banks off ${base} wall before it dies, a BOUNCE shell off ${base + extra} (${plainRun}, ${bouncyRun})`);
    await game.driver.runUntil(() => ownTankIn(game.world)!.powerUpUntilTick <= game.driver.tick(), ticksFor(LONG_POWER_UP_MS) + SETTLE_TICKS);
}

async function checkPauseKeepsPowerUpTime(game: SoloGame): Promise<void> {
    log("--- the pause keeps the power-up's time and the lying pickup's");
    const {world, driver, config} = game, rapid = powerUpIndexOf(config, RAPID);
    const collected = await collect(game, rapid);
    dropTestPickup(world, rapid, TARGET_X, CRATE_ROW_Y);
    await driver.step();
    const leftBefore = ownTankIn(world)!.powerUpUntilTick - driver.tick(), lyingLeftBefore = allPickupsIn(world)[FIRST].expiryTick - driver.tick();
    driver.tap(Key.Escape);
    await driver.step(PAUSE_FRAMES);
    const paused = driver.state.paused;
    driver.tap(Key.Escape);
    await driver.step(RESUME_FRAMES);
    const leftAfter = ownTankIn(world)!.powerUpUntilTick - driver.tick(), lyingLeftAfter = allPickupsIn(world)[FIRST].expiryTick - driver.tick();
    expect(collected && paused && !driver.state.paused && leftAfter > NONE && leftBefore - leftAfter <= RESUME_FRAMES + DEADLINE_SLACK_TICKS,
        `${PAUSE_FRAMES} paused frames leave the power-up's time alone (${leftBefore} ticks left before, ${leftAfter} after)`);
    expect(lyingLeftBefore - lyingLeftAfter <= RESUME_FRAMES + DEADLINE_SLACK_TICKS, `and the lying pickup's (${lyingLeftBefore} -> ${lyingLeftAfter} ticks)`);
    expect(driver.screenRow(BOTTOM_ROW).includes(RAPID), "the HUD still shows the power-up after the pause");
    await driver.runUntil(() => allPickupsIn(world).length === NONE && ownTankIn(world)!.powerUpUntilTick <= driver.tick(), ticksFor(config.powerUps.lifetimeMs) + SETTLE_TICKS);
}

async function checkBotFetches(game: SoloGame): Promise<void> {
    log("--- a bot drives over a pickup near it");
    const {world, driver, config} = game, bot = botTanksIn(world)[FIRST].entity;
    placeUnprotected(world, bot, SHOOTER_X, LANE_Y, EAST);
    world.entityManager.addComponent(bot, new TankBot());
    dropTestPickup(world, powerUpIndexOf(config, RAPID), SHOOTER_X + BOT_FETCH_OFFSET_UNITS, LANE_Y);
    const fetched = await driver.runUntil(() => (tankWithEntity(world, bot)?.powerUpUntilTick ?? POWER_UP_OVER) > driver.tick(), MAX_FRAMES);
    holdBotsStill(world);
    parkBotsOnTheirSpawnPoints(world);
    expect(fetched && allPickupsIn(world).length === NONE, "the bot takes the pickup");
}

async function checkHeavyTank(game: SoloGame): Promise<void> {
    log("--- the heavy tank takes several hits and shows its damage");
    const {world, driver, sounds, config} = game, style = heavyStyleOf(config), kindIndex = config.bot.styles[style].kind, kind = config.tankKinds[kindIndex];
    const own = ownTankIn(world)!.entity, ownKills = ownTankIn(world)!.kills;
    spawnBotTank(world, commandBufferOf(world), {xUnits: TARGET_X, yUnits: LANE_Y, heading: WEST, style}, BOT_OWNER, BOT_TEAM, botWakeTickOf(world), TEST_BOT_NOISE_KEY);
    await driver.step();
    holdBotsStill(world);
    const heavy = tanksIn(world).find(tank => tank.botStyle === style)!;
    placeUnprotected(world, heavy.entity, TARGET_X, LANE_Y, WEST);
    placeUnprotected(world, own, SHOOTER_X, LANE_Y, EAST);
    await driver.step();
    expect(heavy.hitPoints === kind.hitPoints && heavy.kind === kindIndex && heavy.halfX > STANDARD_HALF_EXTENT_UNITS,
        `the heavy spawns as the ${kind.name} kind with ${kind.hitPoints} hit points and a wider body (half extent ${heavy.halfX})`);
    const images = world.resources.get(TankImages), tint = tankTintOf(config, NO_PLAYER, style), direction = directionIndexOf(WEST);
    for (let damage = ONE; damage < kind.hitPoints; damage++) {
        const armorHits = sounds.playsOf(ARMOR_HIT_SOUND).length;
        await fireOnce(game);
        const hit = await driver.runUntil(() => tankWithEntity(world, heavy.entity)?.hitPoints === kind.hitPoints - damage, MAX_FRAMES);
        await driver.step(FLASH_FADE_FRAMES);
        const image = world.entityManager.getComponent<Sprite>(heavy.entity, Sprite)?.image;
        expect(hit && tankWithEntity(world, heavy.entity)!.alive && ownTankIn(world)!.kills === ownKills,
            `hit ${damage} of ${kind.hitPoints} leaves the heavy alive on ${kind.hitPoints - damage} hit points and credits no kill yet`);
        expect(image === images.facing(TankShapeKind.Heavy, direction, tint, damage) && image !== images.facing(TankShapeKind.Heavy, direction, tint, NONE),
            `the heavy is drawn at damage level ${damage}`);
        expect(sounds.playsOf(ARMOR_HIT_SOUND).length > armorHits, `hit ${damage} rings the heavy's armor`);
        await noShellsLeft(game);
    }
    await fireOnce(game);
    const destroyed = await driver.runUntil(() => tankWithEntity(world, heavy.entity)?.alive === false, MAX_FRAMES);
    expect(destroyed && ownTankIn(world)!.kills === ownKills + ONE, `hit ${kind.hitPoints} destroys the heavy and credits exactly one kill`);
    world.entityManager.destroyEntity(heavy.entity);
    await noShellsLeft(game);
}

function newStagesOf(config: TanksConfig): number[] {
    const stages: number[] = [];
    config.stages.forEach((stage, index) => {
        if (NEW_ARENAS.includes(config.arenas[stage.arena].name)) stages.push(index);
    });
    return stages;
}

function heaviesIn(stage: StageConfig, heavyStyle: number): number {
    return stage.bots.filter(point => point.style === heavyStyle).length;
}

interface Box {
    readonly x: number;
    readonly y: number;
    readonly halfX: number;
    readonly halfY: number;
}

function boxesOverlap(a: Box, b: Box): boolean {
    return Math.abs(a.x - b.x) < a.halfX + b.halfX && Math.abs(a.y - b.y) < a.halfY + b.halfY;
}

function crateBoxesIn(world: World): Box[] {
    const boxes: Box[] = [];
    const query = new EntityQuery(world, [Crate, LocalPosition, AABBCollider]);
    query.stream({read: {position: LocalPosition, collider: AABBCollider}}).forEach(({position, collider}) => boxes.push({x: position.x, y: position.y, halfX: collider.halfExtentX, halfY: collider.halfExtentY}));
    query.dispose();
    return boxes;
}

function startsClear(world: World): boolean {
    const blocks = world.resources.get(ArenaBlocks), boxes: Box[] = [...tanksIn(world), ...crateBoxesIn(world)];
    return boxes.every((box, index) => blocks.blockOverlapping(box.x, box.y, box.halfX, box.halfY) === NO_BLOCK
        && boxes.every((other, otherIndex) => otherIndex === index || !boxesOverlap(box, other)));
}

async function checkNewStages(game: SoloGame): Promise<void> {
    log("--- the new arenas load as stages with heavies in their lineups");
    const {world, driver, config} = game, heavyStyle = heavyStyleOf(config), heavyKind = config.bot.styles[heavyStyle].kind, stages = newStagesOf(config);
    expect(stages.length === NEW_ARENAS.length, `${NEW_ARENAS.join(" and ")} are stages ${stages.map(stage => stage + FIRST_STAGE_NUMBER).join(" and ")} of ${config.stages.length}`);
    for (const index of stages) {
        const stage = config.stages[index], arena = config.arenas[stage.arena], heavies = heaviesIn(stage, heavyStyle), stageNumber = index + FIRST_STAGE_NUMBER;
        driver.state.stage = index;
        runRequestsOf(world).restartStage = true;
        const loaded = await driver.runUntil(() => driver.state.phase === TanksPhase.Playing && driver.state.stage === index && driver.activeScene() === arena.scene
            && driver.bots().length === stage.bots.length && driver.countOf(Crate) === arena.cratePoints.length, MAX_FRAMES);
        await driver.step(SETTLE_FRAMES);
        const loadedHeavies = tanksIn(world).filter(tank => tank.botStyle === heavyStyle);
        expect(loaded && driver.screenRow(TOP_ROW).includes(`STAGE ${stageNumber}/${config.stages.length}`) && driver.screenRow(BOTTOM_ROW).includes(arena.name),
            `stage ${stageNumber} loads ${arena.scene} with its ${stage.bots.length} bots and ${arena.cratePoints.length} crates`);
        expect(heavies > NONE && loadedHeavies.length === heavies && loadedHeavies.every(tank => tank.kind === heavyKind && tank.hitPoints === config.tankKinds[heavyKind].hitPoints),
            `stage ${stageNumber} fields ${heavies} heavy tank(s)`);
        expect(startsClear(world), `on stage ${stageNumber} every tank and crate starts clear of the walls and of each other`);
    }
}

class OnlinePlayer {
    private held = new Set<Key>();

    public constructor(public readonly world: DebugWorld, public readonly client: NetworkClient) {
    }

    public hold(keys: readonly Key[]): void {
        const input = this.world.resources.getOrCreate(Input), next = new Set(keys);
        for (const key of this.held) if (!next.has(key)) input.enqueue({type: "keyUp", key, ...NO_MODIFIERS});
        for (const key of next) if (!this.held.has(key)) input.enqueue({type: "keyDown", key, repeat: false, ...NO_MODIFIERS});
        this.held = next;
    }

    public ownTank(): TankView | undefined {
        return ownTankIn(this.world);
    }

    public mispredictions(): number {
        return this.world.resources.getOrCreate(NetworkStats).mispredictionCount;
    }

    public tick(): number {
        return this.world.resources.getOrCreate(PredictionTick).tick;
    }
}

class OnlineMatch {
    public constructor(private readonly network: MemoryNetwork, public readonly server: World, public readonly player: OnlinePlayer) {
    }

    public async run(ticks: number): Promise<void> {
        for (let tick = 0; tick < ticks; tick++) {
            this.network.advance(TICK_MS);
            this.server.step(TICK_MS);
            this.player.world.step(TICK_MS);
            await pendingWorkSettled();
        }
    }

    public async runUntil(done: () => boolean, maxTicks: number = MAX_FRAMES): Promise<boolean> {
        for (let tick = 0; tick < maxTicks; tick++) {
            if (done()) return true;
            await this.run(ONE);
        }
        return done();
    }

    public async shotsOver(ticks: number): Promise<number> {
        const shots = new Set<Entity>();
        this.player.hold([Key.Space]);
        for (let tick = 0; tick < ticks; tick++) {
            await this.run(ONE);
            for (const shell of shellsIn(this.server)) shots.add(shell.entity);
        }
        this.player.hold(NO_KEYS);
        await this.runUntil(() => shellsIn(this.server).length === NONE && shellsIn(this.player.world).length === NONE);
        return shots.size;
    }
}

async function checkOnlineRapid(): Promise<void> {
    log("--- online: a client drives over RAPID, fires faster and mispredicts nothing");
    const network = new MemoryNetwork({seed: NETWORK_SEED, conditions: CONDITIONS});
    const server = await startTanksServer(network, ServerMode.Versus);
    server.world.resources.get(TanksConfig).freeForAll.minParticipants = NO_BOTS;
    const world = new App({platform: projectPlatform()}).createDebugWorld();
    const client = world.resources.insert(new NetworkClient(network.clientTransport, network.now));
    await insertSaveData(world);
    await startCellsDemo(world, new AnsiCellPresenter(new MemoryTerminal(TERMINAL_SIZE)), TANKS_PROJECT);
    const player = new OnlinePlayer(world, client), match = new OnlineMatch(network, server.world, player);
    client.connect(server.url);
    const joined = await match.runUntil(() => client.state === NetworkClientState.Connected && player.ownTank()?.predicted === true);
    placeUnprotected(server.world, ownTankIn(server.world)!.entity, SHOOTER_X, LANE_Y, EAST);
    const placed = await match.runUntil(() => player.ownTank()?.x === SHOOTER_X && player.ownTank()?.y === LANE_Y);
    await match.run(SETTLE_TICKS);
    const plainShots = await match.shotsOver(SHOT_WINDOW_TICKS);
    await match.run(SETTLE_TICKS);
    const mispredictionsBefore = player.mispredictions(), rapid = powerUpIndexOf(server.world.resources.get(TanksConfig), RAPID);
    dropTestPickup(server.world, rapid, ownTankIn(server.world)!.x + PICKUP_AHEAD_UNITS, LANE_Y);
    const shown = await match.runUntil(() => shownPickupsIn(world).length === ONE);
    await match.run(SETTLE_FRAMES);
    player.hold([Key.W]);
    const took = await match.runUntil(() => (player.ownTank()?.powerUpUntilTick ?? POWER_UP_OVER) > player.tick());
    player.hold(NO_KEYS);
    const agreed = await match.runUntil(() => ownTankIn(server.world)?.powerUp === rapid && ownTankIn(server.world)?.powerUpUntilTick === player.ownTank()?.powerUpUntilTick
        && allPickupsIn(server.world).length === NONE && allPickupsIn(world).length === NONE);
    expect(joined && placed && shown && took && agreed, "the client sees the dropped RAPID, drives over it, and the server agrees it took it and removes the pickup");
    const rapidShots = await match.shotsOver(SHOT_WINDOW_TICKS);
    expect(rapidShots >= plainShots * RAPID_SHOT_GAIN, `holding fire for ${SHOT_WINDOW_TICKS} ticks shoots ${rapidShots} shells with RAPID against ${plainShots} without`);
    expect(player.mispredictions() === mispredictionsBefore, `taking RAPID and firing with it costs the client no misprediction (${mispredictionsBefore} -> ${player.mispredictions()})`);
    world.stop();
    server.world.stop();
}

async function main(): Promise<void> {
    const game = await startSolo();
    checkDropChanceIsSeeded(game.config);
    await checkCrateDrops(game);
    await checkEachPowerUp(game);
    await checkShield(game);
    await checkBounce(game);
    await checkPauseKeepsPowerUpTime(game);
    await checkBotFetches(game);
    await checkHeavyTank(game);
    await checkNewStages(game);
    game.world.stop();
    await checkOnlineRapid();
    expect(errors.length === 0, `no errors logged${errors.length > 0 ? ": " + errors.join(" | ") : ""}`);
    expect(warnings.length === 0, `no network warnings logged${warnings.length > 0 ? ": " + warnings.join(" | ") : ""}`);
    consoleOverride.removeConsoleEventListener(recorder);
    if (failures > 0) {
        console.error(`${failures} tanks content integration failures`);
        process.exit(1);
    }
    log("tanks content integration test OK");
    process.exit(0);
}

void main();
