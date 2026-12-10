import type {MarbleDriver, Waypoint} from "../../support/marble/driver";
import {bumperColorOf} from "../../support/marble/effects";
import {SLIPSTREAM_TO_EAST} from "../../support/marble/levelRoutes";
import {expect, finishMarbleTest, log} from "../../support/marble/report";
import {progressStore, startCellsMarble} from "../../support/marble/session";

const BUMPER_ALLEY_LEVEL = 5;
const SLIPSTREAM_LEVEL = 6;
const UNLOCKED_LEVELS: readonly string[] = ["lanes", "labyrinth", "ferries", "summit", "bumper-alley", "slipstream"];
const BUMPER_NAME = "bumperSouthA";
const BUMPER_AT: Waypoint = [-1.8, -3.85];
const BUMPER_SOUND = "bumper.wav";
const BOOST_SOUND = "boost.wav";
const NO_PLAYS = 0;
const ONE_PLAY = 1;
const NO_FALLS = 0;
const ONE_FALL = 1;
const LEAVING_FRAMES = 6;
const NO_SPEED = 0;
const EAST_PAD_NORTH_Z = -2.7;
const EAST_ISLAND_SOUTH_Z = -1.0;
const NEAR_TOP_SPEED = 0.9;
const SETTLE_FRAMES = 60;
const RESTING_HEIGHT_UNITS = 0.4;
const HEIGHT_TOLERANCE_UNITS = 0.05;
const INTO_THE_GAP: Waypoint = [-2.0, 0.0];

function speedOf(driver: MarbleDriver): number {
    const marble = driver.marble();
    return Math.hypot(marble.vx, marble.vz);
}

async function checkBumper(): Promise<void> {
    log("--- a bumper kicks the marble away faster than it arrived, flashing with a sound");
    const session = await startCellsMarble(progressStore([], UNLOCKED_LEVELS)), driver = session.driver, tuning = driver.config.bumpers;
    expect(await driver.startLevelFromTitle(BUMPER_ALLEY_LEVEL), "Bumper Alley starts");
    expect(bumperColorOf(session.world, BUMPER_NAME) === tuning.color, "the bumper rests in its colour");
    let arrivalSpeed = NO_SPEED;
    const [bumperX, bumperZ] = BUMPER_AT;
    const hit = driver.steerUntil(() => bumperX, () => bumperZ, () => {
        const bumped = session.hostCommands.playsOf(BUMPER_SOUND).length > NO_PLAYS;
        if (!bumped) arrivalSpeed = speedOf(driver);
        return bumped;
    });
    driver.release();
    expect(hit && session.hostCommands.playsOf(BUMPER_SOUND).length === ONE_PLAY, "rolling into the bumper plays its sound once");
    expect(bumperColorOf(session.world, BUMPER_NAME) !== tuning.color, "the bumper flashes on the hit");
    let leavingSpeed = NO_SPEED;
    for (let frame = 0; frame < LEAVING_FRAMES; frame++) {
        leavingSpeed = Math.max(leavingSpeed, speedOf(driver));
        driver.step();
    }
    expect(arrivalSpeed > NO_SPEED && leavingSpeed > arrivalSpeed, `the marble leaves faster than it arrived (${arrivalSpeed.toFixed(2)} -> ${leavingSpeed.toFixed(2)} units/s)`);
    driver.step(SETTLE_FRAMES);
    expect(bumperColorOf(session.world, BUMPER_NAME) === tuning.color, "the flash fades back to the bumper colour");
    session.world.stop();
}

async function checkBoostPad(): Promise<void> {
    log("--- a boost pad speeds the marble along its arrow and carries a lined-up marble over a gap");
    const session = await startCellsMarble(progressStore([], UNLOCKED_LEVELS)), driver = session.driver, tuning = driver.config.boostPads;
    expect(await driver.startLevelFromTitle(SLIPSTREAM_LEVEL), "Slipstream starts");
    const alongPad: number[] = [];
    const [aimX, aimZ] = SLIPSTREAM_TO_EAST.aim;
    const lined = driver.follow(SLIPSTREAM_TO_EAST.lineUp);
    const landed = lined && driver.steerUntil(() => aimX, () => aimZ, () => {
        const marble = driver.marble();
        if (session.hostCommands.playsOf(BOOST_SOUND).length > NO_PLAYS && marble.z < EAST_PAD_NORTH_Z) alongPad.push(marble.vz);
        return SLIPSTREAM_TO_EAST.landed(marble);
    });
    driver.release();
    const rising = alongPad.every((speed, index) => index === 0 || speed >= alongPad[index - 1]);
    const topSpeed = alongPad[alongPad.length - 1] ?? NO_SPEED;
    expect(session.hostCommands.playsOf(BOOST_SOUND).length === ONE_PLAY, "rolling onto the pad plays its whoosh once");
    expect(alongPad.length > ONE_PLAY && rising && topSpeed > alongPad[0], `the speed along the arrow rises while on the pad (${alongPad.map(speed => speed.toFixed(1)).join(", ")})`);
    expect(topSpeed >= tuning.maxSpeedUnitsPerSecond * NEAR_TOP_SPEED, `the pad brings the marble near its top speed (${topSpeed.toFixed(2)} of ${tuning.maxSpeedUnitsPerSecond})`);
    driver.step(SETTLE_FRAMES);
    const marble = driver.marble();
    expect(landed && driver.state.falls === NO_FALLS && marble.z > EAST_ISLAND_SOUTH_Z && Math.abs(marble.y - RESTING_HEIGHT_UNITS) < HEIGHT_TOLERANCE_UNITS, `the lined-up marble crosses the gap onto the far island (z ${marble.z.toFixed(2)}, y ${marble.y.toFixed(2)})`);
    session.world.stop();
}

async function checkGapWithoutPad(): Promise<void> {
    log("--- the same gap without a pad swallows the marble");
    const session = await startCellsMarble(progressStore([], UNLOCKED_LEVELS)), driver = session.driver;
    expect(await driver.startLevelFromTitle(SLIPSTREAM_LEVEL), "Slipstream starts");
    const [gapX, gapZ] = INTO_THE_GAP;
    driver.steerUntil(() => gapX, () => gapZ, () => driver.state.falls > NO_FALLS);
    driver.release();
    expect(driver.state.falls === ONE_FALL && session.hostCommands.playsOf(BOOST_SOUND).length === NO_PLAYS, "rolling into the gap away from the pad is a fall");
    session.world.stop();
}

async function main(): Promise<void> {
    await checkBumper();
    await checkBoostPad();
    await checkGapWithoutPad();
    finishMarbleTest("marble bumpers and boost pads");
}

void main();
