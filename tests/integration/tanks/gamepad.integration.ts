import {App, EntityQuery} from "../../../src/engine/core";
import type {DebugWorld, Entity} from "../../../src/engine/core";
import {ANY_PAD, GamepadAxis, GamepadButton} from "../../../src/engine/input";
import {DEFAULT_STICK_DEADZONE_FRACTION} from "../../../src/engine/input/gamepadSettings";
import type {GamepadCommand} from "../../../src/engine/input/gamepadCommandDecoding";
import {LocalPosition} from "../../../src/engine/translation";
import {MemoryTerminal} from "../../../src/engine/testing/memoryPlatform";
import {AnsiCellPresenter} from "../../../src/hosts/terminal";
import {startCellsDemo, TANKS_PROJECT} from "../../support/demoProjects";
import {TerminalScreen} from "../../support/terminalScreen";
import {projectPlatform, TanksDriver} from "../../support/tanks/tanksDriver";
import {TankSoundLog} from "../../support/tanks/tankSoundLog";
import {insertSaveData, tipsSeenStore} from "../../support/tanks/tanksSaves";
import {expect, finishTest, log, recordConsole} from "../../support/integrationReport";
import {TanksPhase} from "../../../demo/tanks/generated/resources";
import type {RumbleConfig} from "../../../demo/tanks/generated/resources";
import {Crate, isAlive, NO_PLAYER, READY_TO_FIRE, Tank} from "../../../demo/tanks/scripts/components";
import {signedHeadingOffset} from "../../../demo/tanks/scripts/directions";
import {OwnShellImpacts} from "../../../demo/tanks/scripts/fx/ownShellImpacts";
import {TanksMenuAction} from "../../../demo/tanks/scripts/ui/menu/menuComponents";

const FRAMES_PER_SECOND = 60;
const FRAME_MS = 1000 / FRAMES_PER_SECOND;
const TERMINAL_SIZE = {columns: 80, rows: 24};
const SETTLE_FRAMES = 5;
const TITLE_FRAMES = 30;
const MAX_SCENE_FRAMES = 2 * FRAMES_PER_SECOND;
const MAX_MENU_PRESSES = 6;
const MEASURED_FRAMES = 12;
const FULL_TILT = 1;
const NEGATIVE_TILT = -1;
const HALF = 0.5;
const HALF_TILT = DEFAULT_STICK_DEADZONE_FRACTION + HALF * (FULL_TILT - DEFAULT_STICK_DEADZONE_FRACTION);
const STICK_AT_REST = 0;
const TURN_RATIO_TOLERANCE = 0.1;
const DRIVE_RATIO_TOLERANCE = 0.15;
const SAME_TOLERANCE = 1e-6;
const DEATH_DELAY_FRAMES = 3 * FRAMES_PER_SECOND;
const ONE_KILL = 1;
const ONE_COMMAND = 1;
const NO_IMPACTS = 0;
const FIRE_HOLD_FRAMES = 3;
const SHELL_FLIGHT_FRAMES = 3 * FRAMES_PER_SECOND;
const LAST_CRATE_HIT_POINT = 1;
const AUTO_FIRE_FRAMES = 2 * FRAMES_PER_SECOND;
const HELD = true;
const NO_CRATE = -1;
const RELEASED = false;

recordConsole();

function rumbleOf(config: RumbleConfig): GamepadCommand {
    return {kind: "rumble", pad: ANY_PAD, durationMs: config.durationMs, strongMagnitude: config.strongMagnitude, weakMagnitude: config.weakMagnitude};
}

function areOnly(commands: readonly GamepadCommand[], expected: GamepadCommand): boolean {
    return commands.length === ONE_COMMAND && JSON.stringify(commands[0]) === JSON.stringify(expected);
}

interface CrateSpot {
    readonly entity: Entity;
    readonly x: number;
    readonly y: number;
}

function crateOnItsLastHitPoint(world: DebugWorld): CrateSpot {
    let spot: CrateSpot = {entity: NO_CRATE, x: 0, y: 0};
    const query = new EntityQuery(world, [Crate, LocalPosition]);
    query.stream({read: {position: LocalPosition}, write: {crate: Crate}}, {includeEntity: true}).forEach(({entity, crate, position}) => {
        if (spot.entity !== NO_CRATE) return;
        crate.hitPoints = LAST_CRATE_HIT_POINT;
        spot = {entity, x: position.x, y: position.y};
    });
    query.dispose();
    return spot;
}

interface OwnTankPose {
    readonly heading: number;
    readonly x: number;
    readonly y: number;
}

function withTanks(world: DebugWorld, visit: (tank: Tank) => void): void {
    const query = new EntityQuery(world, [Tank]);
    query.stream({write: {tank: Tank}}).forEach(({tank}) => visit(tank));
    query.dispose();
}

function ownPose(world: DebugWorld): OwnTankPose {
    let pose: OwnTankPose = {heading: 0, x: 0, y: 0};
    const query = new EntityQuery(world, [Tank, LocalPosition]);
    query.stream({read: {tank: Tank, position: LocalPosition}}).forEach(({tank, position}) => {
        if (tank.playerNumber !== NO_PLAYER) pose = {heading: tank.heading, x: position.x, y: position.y};
    });
    query.dispose();
    return pose;
}

class PadGame {
    public readonly sounds = new TankSoundLog();

    public constructor(public readonly driver: TanksDriver) {
        this.sounds.install(driver.world);
    }

    public async turnWith(start: () => void, stop: () => void): Promise<number> {
        const before = ownPose(this.driver.world);
        start();
        await this.driver.step(MEASURED_FRAMES);
        stop();
        await this.driver.step();
        return Math.abs(signedHeadingOffset(before.heading, ownPose(this.driver.world).heading));
    }

    public async driveWith(tilt: number): Promise<number> {
        const before = ownPose(this.driver.world);
        this.driver.tiltStick(GamepadAxis.LeftY, tilt);
        await this.driver.step(MEASURED_FRAMES);
        this.driver.tiltStick(GamepadAxis.LeftY, STICK_AT_REST);
        await this.driver.step();
        const after = ownPose(this.driver.world);
        return Math.hypot(after.x - before.x, after.y - before.y);
    }

    public async rumblesDuring(act: () => void, frames: number = SETTLE_FRAMES): Promise<readonly GamepadCommand[]> {
        const before = this.sounds.gamepadCommandCount();
        act();
        await this.driver.step(frames);
        return this.sounds.gamepadCommandsSince(before);
    }
}

async function startGame(): Promise<PadGame> {
    const terminal = new MemoryTerminal(TERMINAL_SIZE), world = new App({platform: projectPlatform()}).createDebugWorld();
    await insertSaveData(world, tipsSeenStore());
    await startCellsDemo(world, new AnsiCellPresenter(terminal), TANKS_PROJECT);
    const game = new PadGame(new TanksDriver(world, terminal, new TerminalScreen(TERMINAL_SIZE.columns, TERMINAL_SIZE.rows)));
    await game.driver.step(TITLE_FRAMES);
    return game;
}

async function checkAnalogueStick(game: PadGame): Promise<void> {
    log("--- the left stick turns and drives the tank by how far it is pushed; the d-pad stays digital");
    const driver = game.driver;
    driver.connectPad();
    for (let press = 0; press < MAX_MENU_PRESSES && driver.focusedAction() !== TanksMenuAction.Play; press++) {
        driver.tapPad(GamepadButton.DPadUp);
        await driver.step();
    }
    driver.tapPad(GamepadButton.South);
    const started = await driver.runUntil(() => driver.state.phase === TanksPhase.Playing && driver.ownTank() !== undefined, MAX_SCENE_FRAMES);
    await driver.step(SETTLE_FRAMES);
    expect(started, "South on PLAY starts a run");
    const fullTurn = await game.turnWith(() => driver.tiltStick(GamepadAxis.LeftX, FULL_TILT), () => driver.tiltStick(GamepadAxis.LeftX, STICK_AT_REST));
    const halfTurn = await game.turnWith(() => driver.tiltStick(GamepadAxis.LeftX, HALF_TILT), () => driver.tiltStick(GamepadAxis.LeftX, STICK_AT_REST));
    const padTurn = await game.turnWith(() => driver.holdPad(GamepadButton.DPadRight, HELD), () => driver.holdPad(GamepadButton.DPadRight, RELEASED));
    expect(fullTurn > 0 && Math.abs(halfTurn / fullTurn - HALF) < TURN_RATIO_TOLERANCE,
        `a half-pushed stick turns about half as far as a full one (${halfTurn.toFixed(3)} vs ${fullTurn.toFixed(3)} directions in ${MEASURED_FRAMES} frames)`);
    expect(Math.abs(padTurn - fullTurn) < SAME_TOLERANCE, `the d-pad turns at the full rate (${padTurn.toFixed(3)} directions)`);
    const fullDrive = await game.driveWith(NEGATIVE_TILT);
    await game.driveWith(FULL_TILT);
    const halfDrive = await game.driveWith(-HALF_TILT);
    expect(fullDrive > 0 && Math.abs(halfDrive / fullDrive - HALF) < DRIVE_RATIO_TOLERANCE,
        `a half-pushed stick drives about half as far as a full one (${halfDrive.toFixed(3)} vs ${fullDrive.toFixed(3)} units in ${MEASURED_FRAMES} frames)`);
}

async function checkStartPauses(game: PadGame): Promise<void> {
    log("--- Start pauses and resumes");
    const driver = game.driver;
    driver.tapPad(GamepadButton.Start);
    await driver.step(SETTLE_FRAMES);
    expect(driver.state.paused && driver.menuShows(TanksMenuAction.Resume), "Start opens the pause menu and freezes the stage");
    driver.tapPad(GamepadButton.Start);
    await driver.step(SETTLE_FRAMES);
    expect(!driver.state.paused && !driver.menuShows(TanksMenuAction.Resume), "Start again resumes");
}

function ownNextFireTick(world: DebugWorld): number {
    let tick = READY_TO_FIRE;
    withTanks(world, tank => {
        if (tank.playerNumber !== NO_PLAYER) tick = tank.nextFireTick;
    });
    return tick;
}

async function shotsDuring(game: PadGame, frames: number): Promise<number> {
    let shots = 0, nextFireTick = ownNextFireTick(game.driver.world);
    for (let frame = 0; frame < frames; frame++) {
        await game.driver.step();
        const tick = ownNextFireTick(game.driver.world);
        if (tick > nextFireTick) shots++;
        nextFireTick = tick;
    }
    return shots;
}

async function checkTouchFiresByItself(game: PadGame): Promise<void> {
    log("--- on a touch screen the tank fires by itself");
    const driver = game.driver;
    const padShots = await shotsDuring(game, AUTO_FIRE_FRAMES);
    driver.connectTouchControls();
    const touchShots = await shotsDuring(game, AUTO_FIRE_FRAMES);
    driver.tapPad(GamepadButton.DPadUp);
    await driver.step(SETTLE_FRAMES);
    const laterPadShots = await shotsDuring(game, AUTO_FIRE_FRAMES);
    expect(padShots === 0 && touchShots > 1 && laterPadShots === 0, `the tank fires again and again on touch and only on request on a gamepad (${padShots}, ${touchShots}, ${laterPadShots} shots)`);
    await driver.step(SHELL_FLIGHT_FRAMES);
}

async function checkRumble(game: PadGame): Promise<void> {
    log("--- rumble: strong on the player's death, light on a kill, very light on a crate the player breaks");
    const driver = game.driver, feel = driver.config.feel, world = driver.world;
    const kill = await game.rumblesDuring(() => driver.setPlayerKills((driver.ownTank()?.kills ?? 0) + ONE_KILL));
    expect(areOnly(kill, rumbleOf(feel.killRumble)), `a kill rumbles once with feel.killRumble (${JSON.stringify(kill)})`);
    const botDeath = await game.rumblesDuring(() => withTanks(world, tank => {
        if (tank.playerNumber === NO_PLAYER && isAlive(tank)) tank.respawnTick = driver.tick() + DEATH_DELAY_FRAMES;
    }));
    expect(botDeath.length === 0, `bots dying rumbles nothing (${JSON.stringify(botDeath)})`);
    const impacts = world.resources.getOrCreate(OwnShellImpacts);
    driver.holdPad(GamepadButton.South, HELD);
    await driver.step(FIRE_HOLD_FRAMES);
    driver.holdPad(GamepadButton.South, RELEASED);
    const impacted = await driver.runUntil(() => impacts.count > NO_IMPACTS, SHELL_FLIGHT_FRAMES);
    expect(impacted, `the player's own shell leaves an impact that can credit a crate break (${impacts.count})`);
    await driver.step(Math.ceil(feel.crateBreakCreditMs / FRAME_MS) + SETTLE_FRAMES);
    expect(impacts.count === NO_IMPACTS, `an impact is forgotten after feel.crateBreakCreditMs (${feel.crateBreakCreditMs} ms)`);
    const otherCrate = crateOnItsLastHitPoint(world);
    await driver.step();
    const unclaimed = await game.rumblesDuring(() => world.entityManager.destroyEntity(otherCrate.entity));
    expect(otherCrate.entity !== NO_CRATE && unclaimed.length === 0, `a crate broken by someone else's shell rumbles nothing (${JSON.stringify(unclaimed)})`);
    const ownCrate = crateOnItsLastHitPoint(world);
    await driver.step();
    const ownBreak = await game.rumblesDuring(() => {
        world.resources.getOrCreate(OwnShellImpacts).record(ownCrate.x, ownCrate.y);
        world.entityManager.destroyEntity(ownCrate.entity);
    });
    expect(ownCrate.entity !== NO_CRATE && areOnly(ownBreak, rumbleOf(feel.crateBreakRumble)), `a crate broken by the player's shell rumbles with feel.crateBreakRumble (${JSON.stringify(ownBreak)})`);
    const death = await game.rumblesDuring(() => withTanks(world, tank => {
        if (tank.playerNumber !== NO_PLAYER) tank.respawnTick = driver.tick() + DEATH_DELAY_FRAMES;
    }));
    expect(areOnly(death, rumbleOf(feel.ownDeathRumble)), `the player's death rumbles once with feel.ownDeathRumble (${JSON.stringify(death)})`);
    feel.rumble = false;
    const silenced = await game.rumblesDuring(() => driver.setPlayerKills((driver.ownTank()?.kills ?? 0) + ONE_KILL));
    expect(silenced.length === 0, "with feel.rumble off a kill rumbles nothing");
}

async function main(): Promise<void> {
    const game = await startGame();
    await checkAnalogueStick(game);
    await checkStartPauses(game);
    await checkTouchFiresByItself(game);
    await checkRumble(game);
    game.driver.world.stop();
    finishTest("tanks gamepad integration test");
}

void main();
