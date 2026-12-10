import {Key} from "../../../src/engine/input";
import {Quaternions, Vec} from "../../../src/engine/math";
import {loadMarbleLevel} from "../../../demo/marble/scripts/sceneFlow";
import {shakeAmplitudeNowRad, startShake} from "../../../demo/marble/scripts/viewShake";
import type {MarbleDriver} from "../../support/marble/driver";
import {pivotRotation} from "../../support/marble/effects";
import {LANES_INTO_THE_LEFT_RAIL} from "../../support/marble/levelRoutes";
import {expect, finishMarbleTest} from "../../support/marble/report";
import {progressStore, startCellsMarble} from "../../support/marble/session";

const LANES_LEVEL = 1;
const SETTLE_FRAMES = 10;
const PAUSED_FRAMES = 30;
const NO_SHAKE = 0;
const NO_YAW_RAD = 0;
const PITCH_THEN_ROLL = "XYZ";
const ROTATION_TOLERANCE = 1e-6;
const BUMP_FILE = "bump.wav";
const UNLOCKED_LEVELS = ["first-roll", "lanes"];

function sameRotation(first: readonly number[], second: readonly number[]): boolean {
    return first.length === second.length && first.every((value, i) => Math.abs(value - second[i]) < ROTATION_TOLERANCE);
}

function unshakenRotation(driver: MarbleDriver): readonly number[] {
    const state = driver.state;
    const rotation = Quaternions.eulerToQuatInto(Vec.alloc4(), Vec.alloc3(-state.tiltForwardRad, NO_YAW_RAD, state.tiltRightRad), PITCH_THEN_ROLL);
    return [Vec.x(rotation), Vec.y(rotation), Vec.z(rotation), Vec.w(rotation)];
}

async function main(): Promise<void> {
    const session = await startCellsMarble(progressStore([], UNLOCKED_LEVELS));
    const driver = session.driver, world = session.world, shake = driver.config.viewShake;
    expect(await driver.titleLoaded(), "the title loads");
    loadMarbleLevel(world, LANES_LEVEL);
    expect(await driver.levelLoaded(), "the lanes start");
    driver.step(SETTLE_FRAMES);
    expect(driver.state.shakeRemainingMs === NO_SHAKE && sameRotation(pivotRotation(world), unshakenRotation(driver)), "the view starts still");

    const bumped = driver.follow(LANES_INTO_THE_LEFT_RAIL, () => driver.state.shakeRemainingMs > NO_SHAKE);
    const kicked = driver.state.shakeAmplitudeRad;
    expect(bumped && driver.state.shakeRemainingMs > NO_SHAKE, `rolling hard into the rail shakes the view (${kicked.toFixed(3)} rad)`);
    expect(kicked > NO_SHAKE && kicked <= shake.bump.amplitudeRad * shake.scale, `the shake stays within the configured kick (${kicked.toFixed(3)} <= ${shake.bump.amplitudeRad} rad)`);
    expect(session.hostCommands.playsOf(BUMP_FILE).length > NO_SHAKE, "the bump sound plays with the shake");
    driver.step();
    expect(!sameRotation(pivotRotation(world), unshakenRotation(driver)), "the shake moves the tilt pivot off the board's tilt");

    driver.release();
    driver.press(Key.Escape);
    expect(driver.state.paused, "Esc pauses mid-shake");
    const pausedRemainingMs = driver.state.shakeRemainingMs, pausedRotation = pivotRotation(world);
    startShake(world, shake.bump);
    driver.step(PAUSED_FRAMES);
    expect(driver.state.shakeRemainingMs === pausedRemainingMs, `the shake holds while paused (${driver.state.shakeRemainingMs.toFixed(0)} ms left)`);
    expect(sameRotation(pivotRotation(world), pausedRotation), "the view does not move while paused");
    expect(driver.state.shakeAmplitudeRad === kicked, "a kick while paused does not start a shake");

    driver.press(Key.Escape);
    expect(!driver.state.paused, "Esc resumes");
    driver.stepUntil(() => driver.state.shakeRemainingMs === NO_SHAKE);
    driver.step();
    expect(shakeAmplitudeNowRad(driver.state) === NO_SHAKE, "the shake decays to zero");
    expect(sameRotation(pivotRotation(world), unshakenRotation(driver)), "once the shake is over the view follows the board's tilt alone");
    finishMarbleTest("marble shake");
}

void main();
