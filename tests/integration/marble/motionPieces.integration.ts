import {Key} from "../../../src/engine/input";
import {MarbleSettings} from "../../../demo/marble/generated/resources";
import {loadMarbleLevel} from "../../../demo/marble/scripts/sceneFlow";
import {MarbleTip, MarbleTipSystem} from "../../../demo/marble/scripts/tips";
import type {MarbleDriver, Waypoint} from "../../support/marble/driver";
import {raceGhostOf, shadowOf} from "../../support/marble/effects";
import {conveyorArrowPlaces, landingMarkOf, springColorsOf} from "../../support/marble/motionPieces";
import {expect, finishMarbleTest, log} from "../../support/marble/report";
import {progressStore, startCellsMarble} from "../../support/marble/session";
import type {MarbleSession} from "../../support/marble/session";
import {WORLD3_PLAYS} from "../../support/marble/world3Routes";
import {everyLevelId} from "../../support/marble/worldChecks";
import {playThrough} from "../../support/marble/worldPlays";

const SPRING_YARD_LEVEL = 12;
const CAROUSEL_LEVEL = 14;
const SPRING_YARD_PLAY = 0;
const CAROUSEL_PLAY = 2;
const JUMP_SOUND = "jump.wav";
const LANDING_SOUND = "jumpLanding.wav";
const CONVEYOR_SOUND = "conveyor.wav";
const STILL: Waypoint = [0, 0];
const PAD_AT: Waypoint = [-4.7, -1.5];
const BEFORE_THE_PAD: Waypoint = [-4.7, -0.65];
const ENTRY_SPEEDS: readonly number[] = [-1.8, -2.4, -3, -3.6];
const APEX_TOLERANCE_UNITS = 0.06;
const SPEED_KEPT_TOLERANCE = 0.2;
const LANDING_TOLERANCE_UNITS = 0.25;
const GROUND_UNITS = 0.45;
const MARK_CHECK_FRAMES = 20;
const MOST_FRAMES = 240;
const LEAVE_THE_PAD_UNITS = 1.5;
const BELT_START: Waypoint = [-2, -4.8];
const BELT_MIDDLE: Waypoint = [0.4, -4.8];
const AGAINST_THE_RAIL: Waypoint = [0, -5.2];
const RIDE_FRAMES = 120;
const FIGHT_FRAMES = 240;
const FOUGHT_UNITS = 1;
const BELT_SPEED_FRACTION = 0.9;
const PAUSED_FRAMES = 60;
const FLIGHT_FRAMES = 12;
const NO_PLAYS = 0;
const ONE_PLAY = 1;
const HIGH_IN_THE_AIR_UNITS = 1.4;
const GHOST_TOLERANCE_UNITS = 0.15;
const FLASH_FRAMES = 30;
const START_WAIT_FRAMES = 30;

interface Jump {
    readonly apexUnits: number;
    readonly enteredAt: number;
    readonly flewAt: number;
    readonly landed: Waypoint;
    readonly markedAt: Waypoint | undefined;
}

async function startLevel(unlocked: readonly string[], levelIndex: number): Promise<MarbleSession> {
    const session = await startCellsMarble(progressStore([], unlocked));
    await session.driver.titleLoaded();
    loadMarbleLevel(session.world, levelIndex);
    session.driver.step();
    expect(await session.driver.levelLoaded(), `${session.driver.config.levels[levelIndex].name} starts`);
    return session;
}

function inFlight(driver: MarbleDriver): boolean {
    return driver.marble().y > GROUND_UNITS;
}

function jumpOnce(session: MarbleSession, speed: number): Jump {
    const {driver, world} = session;
    driver.placeMarble(BEFORE_THE_PAD, [STILL[0], speed]);
    let enteredAt = speed;
    driver.stepUntil(() => {
        if (!inFlight(driver)) enteredAt = driver.marble().vz;
        return inFlight(driver);
    });
    const flewAt = driver.marble().vz;
    let apexUnits = driver.marble().y, markedAt: Waypoint | undefined;
    for (let frame = 0; frame < MOST_FRAMES && inFlight(driver); frame++) {
        driver.step();
        apexUnits = Math.max(apexUnits, driver.marble().y);
        if (frame === MARK_CHECK_FRAMES) markedAt = landingMarkOf(world);
    }
    const {x, z} = driver.marble();
    return {apexUnits, enteredAt, flewAt, landed: [x, z], markedAt};
}

async function checkLaunchHeight(unlocked: readonly string[]): Promise<void> {
    log("--- a jump pad throws the marble to the same height at any speed and keeps its speed over ground");
    const session = await startLevel(unlocked, SPRING_YARD_LEVEL), {driver, hostCommands} = session, tuning = driver.config.jumpPads;
    const jumps: Jump[] = [];
    for (const [index, speed] of ENTRY_SPEEDS.entries()) {
        const jump = jumpOnce(session, speed);
        jumps.push(jump);
        expect(hostCommands.playsOf(JUMP_SOUND).length === index + ONE_PLAY, `one launch, one jump sound at ${-speed} units/s`);
        expect(Math.abs(jump.flewAt - jump.enteredAt) < SPEED_KEPT_TOLERANCE, `the speed over ground stays (${jump.enteredAt.toFixed(2)} -> ${jump.flewAt.toFixed(2)})`);
        const [x, z] = jump.landed, mark = jump.markedAt;
        expect(mark !== undefined && Math.hypot(mark[0] - x, mark[1] - z) < LANDING_TOLERANCE_UNITS, `the ring lay where the marble came down (${mark?.map(value => value.toFixed(2)).join()} and ${jump.landed.map(value => value.toFixed(2)).join()})`);
        driver.step(START_WAIT_FRAMES);
        expect(landingMarkOf(session.world) === undefined, "the ring goes once the marble is down");
    }
    const apexes = jumps.map(jump => jump.apexUnits);
    expect(apexes.every(apex => Math.abs(apex - tuning.apexUnits) < APEX_TOLERANCE_UNITS), `every apex is near ${tuning.apexUnits} units (${apexes.map(apex => apex.toFixed(3)).join(", ")})`);
    expect(hostCommands.playsOf(LANDING_SOUND).length === ENTRY_SPEEDS.length, "each landing thuds once");
    driver.placeMarble(PAD_AT, STILL);
    driver.hold([Key.D]);
    expect(driver.stepUntil(() => !inFlight(driver) && driver.marble().x > PAD_AT[0] + LEAVE_THE_PAD_UNITS), "a marble left bouncing on the pad can be steered off it");
    driver.release();
    session.world.stop();
}

async function checkBelt(unlocked: readonly string[]): Promise<void> {
    log("--- a conveyor carries a resting marble, and full tilt beats it");
    const session = await startLevel(unlocked, CAROUSEL_LEVEL), {driver, hostCommands} = session, belt = driver.config.conveyors.beltUnitsPerSecond;
    driver.step(START_WAIT_FRAMES);
    expect(hostCommands.playsOf(CONVEYOR_SOUND).length === NO_PLAYS, "the belt is quiet while the marble is off it");
    driver.placeMarble(BELT_START, STILL);
    driver.step(RIDE_FRAMES);
    const ridden = driver.marble();
    expect(ridden.x > BELT_START[0] + FOUGHT_UNITS && ridden.vx > belt * BELT_SPEED_FRACTION && ridden.vx < belt / BELT_SPEED_FRACTION, `the belt brings the marble to its own speed (${ridden.vx.toFixed(2)} of ${belt} units/s)`);
    expect(hostCommands.playsOf(CONVEYOR_SOUND).length === ONE_PLAY, "one looped hum plays on the belt");
    driver.placeMarble(BELT_MIDDLE, STILL);
    driver.hold([Key.A]);
    driver.step(FIGHT_FRAMES);
    expect(driver.marble().x < BELT_MIDDLE[0] - FOUGHT_UNITS, `full tilt rolls the marble against the arrows (x ${BELT_MIDDLE[0]} -> ${driver.marble().x.toFixed(2)})`);
    driver.placeMarble(AGAINST_THE_RAIL, STILL);
    driver.hold([Key.A, Key.S]);
    driver.step(FIGHT_FRAMES);
    expect(driver.marble().x < AGAINST_THE_RAIL[0] - FOUGHT_UNITS, `the belt cannot pin a marble that also presses against the rail (x ${driver.marble().x.toFixed(2)})`);
    driver.release();
    session.world.stop();
}

function frozenWhilePaused(session: MarbleSession, sample: () => readonly number[]): boolean {
    const {driver} = session;
    driver.press(Key.Escape);
    const before = sample();
    driver.step(PAUSED_FRAMES);
    const after = sample();
    const frozen = driver.state.paused && before.every((value, index) => value === after[index]);
    driver.press(Key.Escape);
    return frozen && !driver.state.paused;
}

async function checkPause(unlocked: readonly string[]): Promise<void> {
    log("--- pausing freezes a marble in the air and on a belt");
    const yard = await startLevel(unlocked, SPRING_YARD_LEVEL), yardDriver = yard.driver;
    yardDriver.placeMarble(BEFORE_THE_PAD, [STILL[0], ENTRY_SPEEDS[ENTRY_SPEEDS.length - 1]]);
    yardDriver.stepUntil(() => inFlight(yardDriver));
    yardDriver.step(FLIGHT_FRAMES);
    const place = (driver: MarbleDriver) => {
        const {x, y, z, vx, vz} = driver.marble();
        return [x, y, z, vx, vz, driver.state.elapsedMs];
    };
    expect(frozenWhilePaused(yard, () => place(yardDriver)), "the marble hangs in the air while paused");
    let apexUnits = yardDriver.marble().y;
    yardDriver.stepUntil(() => {
        apexUnits = Math.max(apexUnits, yardDriver.marble().y);
        return !inFlight(yardDriver);
    });
    expect(Math.abs(apexUnits - yardDriver.config.jumpPads.apexUnits) < APEX_TOLERANCE_UNITS, `the jump goes on to its full height (${apexUnits.toFixed(3)})`);
    yard.world.stop();
    const carousel = await startLevel(unlocked, CAROUSEL_LEVEL), {driver} = carousel;
    driver.placeMarble(BELT_START, STILL);
    driver.step(FLIGHT_FRAMES);
    expect(frozenWhilePaused(carousel, () => [...place(driver), ...conveyorArrowPlaces(carousel.world)]), "the belt neither carries the marble nor moves its arrows while paused");
    driver.step(RIDE_FRAMES);
    expect(driver.marble().x > BELT_START[0] + FOUGHT_UNITS, "after the pause it carries on");
    carousel.world.stop();
}

async function checkGhost(unlocked: readonly string[]): Promise<void> {
    log("--- the race ghost flies the recorded jumps");
    const session = await startLevel(unlocked, SPRING_YARD_LEVEL), {driver, world} = session, play = playThrough(WORLD3_PLAYS[SPRING_YARD_PLAY]);
    const run: {ms: number; x: number; y: number; z: number}[] = [];
    driver.observeSteps(() => {
        const {x, y, z} = driver.marble();
        run.push({ms: driver.state.elapsedMs, x, y, z});
    });
    expect(play(driver) && driver.won, "the bot clears Spring Yard");
    driver.stopObservingSteps();
    driver.awaitResults();
    driver.press(Key.R);
    expect(await driver.levelLoaded(), "R races the ghost");
    let highest = 0, farthest = 0;
    driver.observeSteps(() => {
        const ghost = raceGhostOf(world), recorded = run.find(sample => sample.ms >= driver.state.elapsedMs);
        if (!ghost.shown || recorded === undefined || driver.won) return;
        highest = Math.max(highest, ghost.y);
        farthest = Math.max(farthest, Math.hypot(ghost.x - recorded.x, ghost.y - recorded.y, ghost.z - recorded.z));
    });
    expect(play(driver) && driver.won, "the bot clears it again");
    driver.stopObservingSteps();
    expect(highest > HIGH_IN_THE_AIR_UNITS && farthest < GHOST_TOLERANCE_UNITS, `the ghost rises to ${highest.toFixed(2)} units and stays within ${farthest.toFixed(3)} units of the recorded run`);
    world.stop();
}

async function checkLooks(unlocked: readonly string[]): Promise<void> {
    log("--- the shadow follows the jump; reduced effects keep the pad from flashing and the arrows from moving");
    const session = await startLevel(unlocked, SPRING_YARD_LEVEL), {driver, world} = session, tuning = driver.config.jumpPads, settings = world.resources.get(MarbleSettings);
    const flashes = () => {
        driver.placeMarble(BEFORE_THE_PAD, [STILL[0], ENTRY_SPEEDS[1]]);
        driver.stepUntil(() => inFlight(driver));
        let flashed = false, shadowBelow = true;
        for (let frame = 0; frame < FLASH_FRAMES; frame++) {
            driver.step();
            const shadow = shadowOf(world), marble = driver.marble();
            flashed ||= springColorsOf(world).some(color => color !== tuning.color);
            shadowBelow &&= shadow.shown && shadow.y < marble.y;
        }
        driver.stepUntil(() => !inFlight(driver));
        driver.step(FLASH_FRAMES);
        return {flashed, shadowBelow};
    };
    const full = flashes();
    expect(full.flashed && full.shadowBelow, "the pad flashes on the launch and the marble's shadow stays under it");
    settings.fullEffects = false;
    expect(!flashes().flashed, "with reduced effects the pad keeps its colour");
    settings.fullEffects = true;
    loadMarbleLevel(world, CAROUSEL_LEVEL);
    driver.step();
    await driver.levelLoaded();
    const moved = () => {
        driver.step();
        const before = conveyorArrowPlaces(world);
        driver.step(FLASH_FRAMES);
        return conveyorArrowPlaces(world).some((place, index) => place !== before[index]);
    };
    expect(moved(), "the arrows run along the belt");
    settings.fullEffects = false;
    expect(!moved(), "with reduced effects they stand still");
    settings.fullEffects = true;
    world.stop();
}

async function checkTips(unlocked: readonly string[]): Promise<void> {
    log("--- each piece introduces itself once");
    for (const [level, play, tip] of [[SPRING_YARD_LEVEL, SPRING_YARD_PLAY, MarbleTip.JumpPad], [CAROUSEL_LEVEL, CAROUSEL_PLAY, MarbleTip.Conveyor]] as const) {
        const session = await startLevel(unlocked, level), {driver, world} = session, shown: MarbleTip[] = [];
        let previous: MarbleTip | undefined;
        driver.observeSteps(() => {
            const current = world.tryGetSystem(MarbleTipSystem)?.currentTip;
            if (current !== undefined && current !== previous) shown.push(current);
            previous = current;
        });
        expect(playThrough(WORLD3_PLAYS[play])(driver) && driver.won, `the bot clears ${driver.config.levels[level].name}`);
        driver.stopObservingSteps();
        expect(shown.filter(seen => seen === tip).length === ONE_PLAY, `the ${tip} tip shows once (${shown.join(", ")})`);
        world.stop();
    }
}

async function main(): Promise<void> {
    const ids = await everyLevelId();
    await checkLaunchHeight(ids);
    await checkBelt(ids);
    await checkPause(ids);
    await checkGhost(ids);
    await checkLooks(ids);
    await checkTips(ids);
    finishMarbleTest("marble jump pads and conveyors");
}

void main();
