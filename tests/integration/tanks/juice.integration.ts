import {App, EntityQuery} from "../../../src/engine/core";
import type {DebugWorld, Entity, World} from "../../../src/engine/core";
import {Input, Key, NO_MODIFIERS} from "../../../src/engine/input";
import {ACTION_NOT_HELD, ActionInput, GhostOwner, NetworkClient, NetworkClientState, NetworkStats, PredictedGhost, PredictedSimulationGroup, PredictionTick, writeActionInputValue} from "../../../src/engine/network";
import {Camera, TextSprite} from "../../../src/engine/rendering";
import {Sprite} from "../../../src/engine/rendering/2d";
import {PrefabSpawner} from "../../../src/engine/scene";
import type {PrefabAsset, SpawnedPrefab} from "../../../src/engine/scene";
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
import {insertSaveData} from "../../support/tanks/tanksSaves";
import {startTanksServer} from "../../support/tanks/tanksServer";
import {ServerMode, TanksPhase} from "../../../demo/tanks/generated/config";
import {projectInputActionsOf} from "../../../demo/tanks/generated/inputActions";
import {isAlive, isProtectedAt, NO_PLAYER, Shell, Tank} from "../../../demo/tanks/scripts/components";
import {directionIndexOf} from "../../../demo/tanks/scripts/directions";
import {TankBot} from "../../../demo/tanks/scripts/bots/tankBot";
import {TankLook, TanksEffect} from "../../../demo/tanks/scripts/look/lookComponents";
import {TankImages, TREAD_PHASES} from "../../../demo/tanks/scripts/look/tankImages";
import {tankTintOf} from "../../../demo/tanks/scripts/look/playerTints";
import {tankKindAt} from "../../../demo/tanks/scripts/tankKinds";
import {Decal, DecalKind, DecalPool} from "../../../demo/tanks/scripts/fx/decals";
import {CameraShake} from "../../../demo/tanks/scripts/fx/cameraShake";
import {HitStop} from "../../../demo/tanks/scripts/fx/hitStop";
import {KillPopup} from "../../../demo/tanks/scripts/fx/killPopups";
import {SpawnRing} from "../../../demo/tanks/scripts/fx/spawnShimmer";

const FRAMES_PER_SECOND = 60;
const FRAME_MS = 1000 / FRAMES_PER_SECOND;
const TERMINAL_SIZE = {columns: 80, rows: 24};
const SETTLE_FRAMES = 5;
const MAX_SCENE_FRAMES = 3 * FRAMES_PER_SECOND;
const MAX_WAIT_FRAMES = 10 * FRAMES_PER_SECOND;
const STAGE_CLEAR_FRAMES = 6 * FRAMES_PER_SECOND;
const DRIVE_FRAMES = FRAMES_PER_SECOND;
const FADE_MARGIN_FRAMES = 5;
const TREAD_CAP = 12;
const HIT_STOP_FRAMES = 3;
const HALF_SHAKE = 0.5;
const NO_SHAKE = 0;
const SHAKE_TOLERANCE = 1e-6;
const ROW_Y = -17.5;
const SHOOTER_X = -30;
const TARGET_X = -15;
const EAST = 0;
const WEST = 8;
const FULL_PRESS = 1;
const NONE = 0;
const ONE_TICK = 1;
const NETWORK_SEED = 20261210;
const CONDITIONS: MemoryNetworkConditions = {oneWayLatencyMs: 40, jitterMs: 8, lossFraction: 0, retransmitDelayMs: 0};
const ONLINE_TERMINAL_SIZE = {columns: 100, rows: 30};
const TELEPORTS = 6;
const TELEPORT_GAP_FRAMES = 20;
const TELEPORT_X_STEP = 3;
const ONLINE_START_X = -30;
const ONLINE_KILL_FRAMES = FRAMES_PER_SECOND;
const FX_PREFAB_FOLDER = "prefabs/fx/";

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
const recorder: Console = Object.create(originalConsole);
recorder.error = (...data: unknown[]) => errors.push(data.map(String).join(" "));
consoleOverride.addConsoleEventListener(recorder);

function closeTo(actual: number, expected: number): boolean {
    return Math.abs(actual - expected) <= SHAKE_TOLERANCE;
}

function countOf(world: World, type: typeof TanksEffect | typeof Decal | typeof KillPopup | typeof SpawnRing | typeof Shell): number {
    const query = new EntityQuery(world, [type]);
    const count = query.entityCountIncludingDisabled();
    query.dispose();
    return count;
}

function decalOpacities(world: World, kind: DecalKind): number[] {
    const opacities: number[] = [];
    const query = new EntityQuery(world, [Decal, Sprite]);
    query.stream({read: {decal: Decal, sprite: Sprite}}).forEach(({decal, sprite}) => {
        if (decal.kind === kind) opacities.push(sprite.opacity);
    });
    query.dispose();
    return opacities;
}

interface TankRow {
    readonly entity: Entity;
    readonly tank: Tank;
    readonly look: TankLook;
    readonly sprite: Sprite;
    readonly x: number;
    readonly y: number;
}

function tankRows(world: World): TankRow[] {
    const rows: TankRow[] = [];
    const query = new EntityQuery(world, [Tank, TankLook, Sprite, LocalPosition]);
    query.stream({read: {tank: Tank, look: TankLook, sprite: Sprite, position: LocalPosition}}, {includeEntity: true}).forEach(({entity, tank, look, sprite, position}) => {
        rows.push({entity, tank: tank as Tank, look: look as TankLook, sprite: sprite as Sprite, x: position.x, y: position.y});
    });
    query.dispose();
    return rows;
}

function ownTankRow(world: World): TankRow {
    return tankRows(world).find(row => row.tank.playerNumber !== NO_PLAYER)!;
}

function tankRowOf(world: World, entity: Entity): TankRow | undefined {
    return tankRows(world).find(row => row.entity === entity);
}

function placeTank(world: World, entity: Entity, x: number, y: number, heading: number): void {
    const query = new EntityQuery(world, [Tank, LocalPosition]);
    query.stream({write: {tank: Tank, position: LocalPosition}}, {includeEntity: true}).forEach(({entity: candidate, tank, position}) => {
        if (candidate !== entity) return;
        position.x = x;
        position.y = y;
        tank.heading = heading;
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

function pressFireFor(world: World, entity: Entity, value: number): void {
    const actions = projectInputActionsOf(world);
    const query = new EntityQuery(world, [Tank, ActionInput]);
    query.stream({write: {input: ActionInput}}, {includeEntity: true}).forEach(({entity: candidate, input}) => {
        if (candidate === entity) writeActionInputValue(input, actions.fire, value);
    });
    query.dispose();
}

function cameraPosition(world: World): string {
    let at = "";
    const query = new EntityQuery(world, [Camera, LocalPosition]);
    query.stream({read: {position: LocalPosition}}).forEach(({position}) => {
        at = `${position.x},${position.y}`;
    });
    query.dispose();
    return at;
}

function popupTexts(world: World): string[] {
    const texts: string[] = [];
    const query = new EntityQuery(world, [KillPopup, TextSprite]);
    query.stream({read: {text: TextSprite}}).forEach(({text}) => texts.push(...text.image));
    query.dispose();
    return texts;
}

function isVulnerable(world: World, entity: Entity): boolean {
    const row = tankRowOf(world, entity);
    return row !== undefined && isAlive(row.tank) && !isProtectedAt(row.tank, world.resources.getOrCreate(PredictionTick).tick);
}

async function startSolo(): Promise<TanksDriver> {
    const terminal = new MemoryTerminal(TERMINAL_SIZE), world = new App({platform: projectPlatform()}).createDebugWorld();
    await insertSaveData(world);
    await startCellsDemo(world, new AnsiCellPresenter(terminal), TANKS_PROJECT);
    const driver = new TanksDriver(world, terminal, new TerminalScreen(TERMINAL_SIZE.columns, TERMINAL_SIZE.rows));
    await driver.step(SETTLE_FRAMES);
    driver.tap(Key.Enter);
    const playing = await driver.runUntil(() => driver.state.phase === TanksPhase.Playing && driver.ownTank() !== undefined && driver.bots().length > NONE, MAX_SCENE_FRAMES);
    expect(playing, "PLAY starts the first stage with the player and its bots");
    holdBotsStill(world);
    return driver;
}

async function checkTreadMarks(driver: TanksDriver): Promise<void> {
    const world = driver.world, treads = driver.config.effects.treadMarks;
    const own = ownTankRow(world).entity;
    treads.decal.maxDecals = TREAD_CAP;
    placeTank(world, own, SHOOTER_X, ROW_Y, EAST);
    await driver.step(SETTLE_FRAMES);
    expect(decalOpacities(world, DecalKind.TreadMark).length === NONE, "a tank standing still lays no tread marks");
    driver.hold([Key.W]);
    await driver.step(DRIVE_FRAMES);
    driver.hold([]);
    await driver.step(ONE_TICK);
    const marks = decalOpacities(world, DecalKind.TreadMark);
    expect(marks.length === TREAD_CAP && marks.some(opacity => opacity > NONE),
        `driving lays tread marks, capped at the pool's ${TREAD_CAP} (${marks.length} marks)`);
    await driver.step(Math.ceil(treads.decal.fadeMs / FRAME_MS) + FADE_MARGIN_FRAMES);
    const faded = decalOpacities(world, DecalKind.TreadMark);
    expect(faded.length === TREAD_CAP && faded.every(opacity => opacity === NONE), `the tread marks fade out within ${treads.decal.fadeMs} ms`);
}

async function checkRecoil(driver: TanksDriver): Promise<void> {
    const world = driver.world, own = ownTankRow(world).entity, config = driver.config, recoil = config.feel.recoil;
    placeTank(world, own, SHOOTER_X, ROW_Y, EAST);
    await driver.step(SETTLE_FRAMES);
    const shellsBefore = countOf(world, Shell);
    driver.hold([Key.Space]);
    const fired = await driver.runUntil(() => countOf(world, Shell) > shellsBefore, FRAMES_PER_SECOND);
    driver.hold([]);
    await driver.step(ONE_TICK);
    const kicked = ownTankRow(world), direction = directionIndexOf(kicked.tank.heading), tint = tankTintOf(config, kicked.tank.playerNumber, kicked.tank.botStyle);
    const images = world.resources.get(TankImages), phase = Math.floor(kicked.look.treadTravelUnits / config.look.treadLinkUnits) % TREAD_PHASES, shape = tankKindAt(config, kicked.tank.kind).shape;
    expect(fired && kicked.look.recoilRemainingMs > NONE && kicked.sprite.image === images.facing(shape, direction, tint, NONE, recoil.barrelPixels, phase),
        `firing kicks the barrel back ${recoil.barrelPixels} pixels (${kicked.look.recoilRemainingMs.toFixed(0)} ms left)`);
    await driver.step(Math.ceil(recoil.durationMs / FRAME_MS) + ONE_TICK);
    const settled = ownTankRow(world);
    expect(settled.look.recoilRemainingMs === NONE && settled.sprite.image === images.facing(shape, direction, tint, NONE, NONE, phase), "the barrel returns once the recoil is over");
    await driver.runUntil(() => countOf(world, Shell) === NONE, MAX_WAIT_FRAMES);
}

class SimulationSteps {
    public stepsThisFrame = NONE;

    public constructor(world: World) {
        const group = world.tryGetSystem(PredictedSimulationGroup)!, simulateTick = group.simulateTick.bind(group);
        group.simulateTick = (tick: number, isResimulating: boolean) => {
            this.stepsThisFrame++;
            simulateTick(tick, isResimulating);
        };
    }

    public async stepCounting(driver: TanksDriver): Promise<number> {
        this.stepsThisFrame = NONE;
        await driver.step();
        return this.stepsThisFrame;
    }
}

interface KillWatch {
    readonly killed: boolean;
    readonly stepsPerFrame: number[];
    readonly distance: number;
    readonly shaken: boolean;
}

async function shootBot(driver: TanksDriver, steps: SimulationSteps, bot: Entity, framesAfter: number): Promise<KillWatch> {
    const world = driver.world, own = ownTankRow(world).entity, shake = world.resources.get(CameraShake);
    await driver.runUntil(() => isAlive(tankRowOf(world, bot)!.tank), MAX_WAIT_FRAMES);
    placeTank(world, own, SHOOTER_X, ROW_Y, EAST);
    placeTank(world, bot, TARGET_X, ROW_Y, WEST);
    await driver.runUntil(() => isVulnerable(world, bot), MAX_WAIT_FRAMES);
    const killsBefore = ownTankRow(world).tank.kills, shooter = ownTankRow(world), target = tankRowOf(world, bot)!;
    const distance = Math.hypot(target.x - shooter.x, target.y - shooter.y), cameraBefore = cameraPosition(world);
    driver.hold([Key.Space]);
    const killed = await driver.runUntil(() => ownTankRow(world).tank.kills > killsBefore, MAX_WAIT_FRAMES);
    driver.hold([]);
    const stepsPerFrame: number[] = [];
    let shaken = shake.amplitudeNow() > NO_SHAKE || cameraPosition(world) !== cameraBefore;
    for (let frame = 0; frame < framesAfter; frame++) {
        stepsPerFrame.push(await steps.stepCounting(driver));
        shaken ||= shake.amplitudeNow() > NO_SHAKE || cameraPosition(world) !== cameraBefore;
    }
    return {killed, stepsPerFrame, distance, shaken};
}

function heldFramesOf(stepsPerFrame: readonly number[]): number {
    const first = stepsPerFrame.indexOf(NONE);
    if (first < NONE) return NONE;
    let held = NONE;
    while (stepsPerFrame[first + held] === NONE) held++;
    return stepsPerFrame.slice(first + held).every(count => count === ONE_TICK) ? held : -held;
}

async function checkKillFeel(driver: TanksDriver): Promise<void> {
    const world = driver.world, config = driver.config, feel = config.feel, steps = new SimulationSteps(world);
    const bot = tankRows(world).find(row => row.tank.playerNumber === NO_PLAYER)!.entity, shake = world.resources.get(CameraShake);
    feel.hitStopFrames = HIT_STOP_FRAMES;
    feel.shakeScale = HALF_SHAKE;
    const first = await shootBot(driver, steps, bot, HIT_STOP_FRAMES + SETTLE_FRAMES);
    expect(first.killed && heldFramesOf(first.stepsPerFrame) === HIT_STOP_FRAMES,
        `a solo kill holds the simulation for ${HIT_STOP_FRAMES} frames, then it runs on (steps per frame ${first.stepsPerFrame.join(", ")})`);
    const points = Math.round(config.scoring.pointsPerKill * config.difficulties[driver.state.difficulty].scoreMultiplier);
    const texts = popupTexts(world);
    expect(texts.includes(`+${points}`), `the kill floats up "+${points}" (${texts.join(" | ")})`);
    const nearby = feel.nearbyExplosionShake;
    const expectedShake = nearby.amplitudeUnits * HALF_SHAKE * (1 - first.distance / feel.nearbyExplosionRangeUnits);
    expect(first.shaken && closeTo(shake.amplitudeUnits, expectedShake),
        `the explosion ${first.distance} units away shakes the screen at the settings' half scale (${shake.amplitudeUnits} vs ${expectedShake})`);

    await driver.step(Math.ceil(nearby.durationMs / FRAME_MS) + ONE_TICK);
    feel.shakeScale = NO_SHAKE;
    const second = await shootBot(driver, steps, bot, HIT_STOP_FRAMES + SETTLE_FRAMES);
    expect(second.killed && !second.shaken, "with the screen shake set to 0 a nearby explosion leaves the camera still");

    feel.shakeScale = HALF_SHAKE;
    await driver.runUntil(() => isAlive(tankRowOf(world, bot)!.tank), MAX_WAIT_FRAMES);
    const own = ownTankRow(world).entity;
    placeTank(world, own, SHOOTER_X, ROW_Y, EAST);
    placeTank(world, bot, TARGET_X, ROW_Y, WEST);
    await driver.runUntil(() => isVulnerable(world, own), MAX_WAIT_FRAMES);
    pressFireFor(world, bot, FULL_PRESS);
    const died = await driver.runUntil(() => !isAlive(ownTankRow(world).tank), MAX_WAIT_FRAMES);
    pressFireFor(world, bot, ACTION_NOT_HELD);
    await driver.step(ONE_TICK);
    const deathSteps = [await steps.stepCounting(driver), await steps.stepCounting(driver)];
    const expectedDeathShake = feel.ownDeathShake.amplitudeUnits * HALF_SHAKE;
    expect(died && closeTo(shake.amplitudeUnits, expectedDeathShake), `your own death shakes the screen harder, at the settings' half scale (${shake.amplitudeUnits} vs ${expectedDeathShake})`);
    expect(deathSteps.every(count => count === ONE_TICK), `dying is no kill of yours and holds nothing (steps per frame ${deathSteps.join(", ")})`);
}

async function checkNoLeakAfterStage(driver: TanksDriver): Promise<void> {
    const world = driver.world, state = driver.state, stage = driver.config.stages[state.stage];
    const effectsBefore = countOf(world, TanksEffect), decalsBefore = countOf(world, Decal);
    driver.setPlayerKills(stage.killsToWin);
    const cleared = await driver.runUntil(() => state.phase === TanksPhase.StageClear, MAX_WAIT_FRAMES);
    const leaving = await driver.runUntil(() => state.phase === TanksPhase.Starting, STAGE_CLEAR_FRAMES);
    await driver.step(ONE_TICK);
    const left = [TanksEffect, Decal, KillPopup, SpawnRing].map(type => countOf(world, type as typeof TanksEffect));
    expect(cleared && leaving && effectsBefore > NONE && decalsBefore > NONE && left.every(count => count === NONE),
        `leaving a stage removes every effect (${effectsBefore} effects and ${decalsBefore} decals before, ${left.join("/")} effects/decals/popups/rings after)`);
    const next = await driver.runUntil(() => state.phase === TanksPhase.Playing && driver.ownTank() !== undefined, MAX_SCENE_FRAMES);
    holdBotsStill(world);
    driver.hold([Key.W]);
    await driver.step(DRIVE_FRAMES);
    driver.hold([]);
    const marks = decalOpacities(world, DecalKind.TreadMark).length;
    expect(next && marks > NONE && marks <= driver.config.effects.treadMarks.decal.maxDecals, `the next stage refills the tread mark pool within its cap (${marks} marks)`);
}

async function checkSolo(): Promise<void> {
    const driver = await startSolo();
    await checkTreadMarks(driver);
    await checkRecoil(driver);
    await checkKillFeel(driver);
    await checkNoLeakAfterStage(driver);
}

interface OnlinePlayer {
    readonly world: DebugWorld;
    readonly client: NetworkClient;
}

interface EffectSpy {
    effectSpawns: number;
    effectSpawnsWhileResimulating: number;
    decalsPlacedWhileResimulating: number;
    resimulating: boolean;
}

function spyOnEffects(world: World): EffectSpy {
    const spy: EffectSpy = {effectSpawns: NONE, effectSpawnsWhileResimulating: NONE, decalsPlacedWhileResimulating: NONE, resimulating: false};
    const group = world.tryGetSystem(PredictedSimulationGroup)!, simulateTick = group.simulateTick.bind(group);
    group.simulateTick = (tick: number, isResimulating: boolean) => {
        spy.resimulating = isResimulating;
        try {
            simulateTick(tick, isResimulating);
        } finally {
            spy.resimulating = false;
        }
    };
    const spawner = world.resources.get(PrefabSpawner), spawn = spawner.spawn.bind(spawner);
    spawner.spawn = (writer: Parameters<PrefabSpawner["spawn"]>[0], prefab: PrefabAsset): SpawnedPrefab => {
        if (prefab.sourcePath.includes(FX_PREFAB_FOLDER)) {
            spy.effectSpawns++;
            if (spy.resimulating) spy.effectSpawnsWhileResimulating++;
        }
        return spawn(writer, prefab);
    };
    const place = DecalPool.prototype.place;
    DecalPool.prototype.place = function placeSpied(this: DecalPool, ...args: Parameters<DecalPool["place"]>): void {
        if (spy.resimulating) spy.decalsPlacedWhileResimulating++;
        place.apply(this, args);
    };
    return spy;
}

async function stepOnline(network: MemoryNetwork, server: World, player: OnlinePlayer, frames: number): Promise<void> {
    for (let frame = 0; frame < frames; frame++) {
        network.advance(FRAME_MS);
        server.step(FRAME_MS);
        player.world.step(FRAME_MS);
        await pendingWorkSettled();
    }
}

function serverTankOf(server: World, owner: number): Entity | undefined {
    let found: Entity | undefined;
    const query = new EntityQuery(server, [Tank, GhostOwner]);
    query.stream({read: {tank: Tank, owner: GhostOwner}}, {includeEntity: true}).forEach(({entity, tank, owner: ghostOwner}) => {
        if (ghostOwner.connectionId === owner && tank.playerNumber !== NO_PLAYER) found = entity;
    });
    query.dispose();
    return found;
}

function hasPredictedOwnTank(world: World): boolean {
    let predicted = false;
    const query = new EntityQuery(world, [Tank, PredictedGhost]);
    query.stream({read: {tank: Tank}}).forEach(({tank}) => {
        predicted ||= tank.playerNumber !== NO_PLAYER;
    });
    query.dispose();
    return predicted;
}

function addServerKill(server: World, entity: Entity): void {
    const query = new EntityQuery(server, [Tank]);
    query.stream({write: {tank: Tank}}, {includeEntity: true}).forEach(({entity: candidate, tank}) => {
        if (candidate === entity) tank.kills++;
    });
    query.dispose();
}

async function checkOnline(): Promise<void> {
    const network = new MemoryNetwork({seed: NETWORK_SEED, conditions: CONDITIONS});
    const server = (await startTanksServer(network, ServerMode.Versus)), serverWorld = server.world;
    const world = new App({platform: projectPlatform()}).createDebugWorld();
    const client = world.resources.insert(new NetworkClient(network.clientTransport, network.now));
    await insertSaveData(world);
    await startCellsDemo(world, new AnsiCellPresenter(new MemoryTerminal(ONLINE_TERMINAL_SIZE)), TANKS_PROJECT);
    const player: OnlinePlayer = {world, client};
    const spy = spyOnEffects(world);
    client.connect(server.url);
    let joined = false;
    for (let frame = 0; frame < MAX_WAIT_FRAMES && !joined; frame++) {
        await stepOnline(network, serverWorld, player, ONE_TICK);
        joined = client.state === NetworkClientState.Connected && hasPredictedOwnTank(world);
    }
    expect(joined, "an online player joins with its own predicted tank");
    const serverTank = serverTankOf(serverWorld, client.connectionId)!;
    const stats = world.resources.getOrCreate(NetworkStats), resimulatedBefore = stats.resimulatedTickCount;
    const keys = new HeldKeys(world);
    keys.hold([Key.W, Key.Space]);
    for (let teleport = 0; teleport < TELEPORTS; teleport++) {
        placeTank(serverWorld, serverTank, ONLINE_START_X + teleport * TELEPORT_X_STEP, ROW_Y, EAST);
        await stepOnline(network, serverWorld, player, TELEPORT_GAP_FRAMES);
    }
    keys.hold([]);
    const resimulated = stats.resimulatedTickCount - resimulatedBefore;
    expect(resimulated > NONE && spy.effectSpawns > NONE && spy.effectSpawnsWhileResimulating === NONE && spy.decalsPlacedWhileResimulating === NONE,
        `an online client re-simulating after forced mispredictions spawns no effect while re-simulating (${resimulated} ticks re-simulated, ${spy.effectSpawns} effects spawned, ${spy.effectSpawnsWhileResimulating} and ${spy.decalsPlacedWhileResimulating} decals while re-simulating)`);

    const hitStop = world.resources.getOrCreate(HitStop), ticks: number[] = [world.resources.getOrCreate(PredictionTick).tick];
    let held = false;
    addServerKill(serverWorld, serverTank);
    for (let frame = 0; frame < ONLINE_KILL_FRAMES; frame++) {
        await stepOnline(network, serverWorld, player, ONE_TICK);
        held ||= hitStop.isHoldingThisFrame || hitStop.framesLeft > NONE;
        ticks.push(world.resources.getOrCreate(PredictionTick).tick);
    }
    const kills = tankRows(world).find(row => row.tank.playerNumber !== NO_PLAYER)?.tank.kills ?? NONE;
    const alwaysAdvancing = ticks.every((tick, index) => index === NONE || tick > ticks[index - ONE_TICK]);
    expect(kills > NONE && !held && alwaysAdvancing, `an online kill never freezes the client (${kills} kills, prediction ticks always advancing: ${alwaysAdvancing})`);
}

class HeldKeys {
    private held = new Set<Key>();

    public constructor(private readonly world: World) {
    }

    public hold(keys: readonly Key[]): void {
        const input = this.world.resources.getOrCreate(Input), next = new Set(keys);
        for (const key of this.held) if (!next.has(key)) input.enqueue({type: "keyUp", key, ...NO_MODIFIERS});
        for (const key of next) if (!this.held.has(key)) input.enqueue({type: "keyDown", key, repeat: false, ...NO_MODIFIERS});
        this.held = next;
    }
}

async function main(): Promise<void> {
    await checkSolo();
    await checkOnline();
    expect(errors.length === NONE, `no errors logged${errors.length > NONE ? ": " + errors.join(" | ") : ""}`);
    consoleOverride.removeConsoleEventListener(recorder);
    if (failures > NONE) {
        console.error(`${failures} tanks juice integration failures`);
        process.exit(1);
    }
    log("tanks juice integration test OK");
    process.exit(0);
}

void main();
