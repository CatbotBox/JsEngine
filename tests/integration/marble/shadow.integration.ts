import {lerpPackedRgb} from "../../../src/engine/animation";
import {EntityQuery} from "../../../src/engine/core";
import {Velocity} from "../../../src/engine/motion";
import {BLACK_RGB} from "../../../src/engine/rendering";
import {LocalPosition} from "../../../src/engine/translation";
import {Marble} from "../../../demo/marble/scripts/components";
import {loadMarbleLevel} from "../../../demo/marble/scripts/sceneFlow";
import type {MarbleDriver} from "../../support/marble/driver";
import {brightnessOf, shadowCount, shadowOf} from "../../support/marble/effects";
import type {ShadowSample} from "../../support/marble/effects";
import {LABYRINTH_INTO_HOLE, playLabyrinthToMiddleCheckpoint, playSummitToRamp, SUMMIT_UP_THE_RAMP} from "../../support/marble/levelRoutes";
import {expect, finishMarbleTest} from "../../support/marble/report";
import {progressStore, startCellsMarble} from "../../support/marble/session";
import type {MarbleSession} from "../../support/marble/session";

const FIRST_LEVEL = 0;
const LABYRINTH_LEVEL = 2;
const SUMMIT_LEVEL = 4;
const SETTLE_FRAMES = 30;
const LANDING_FRAMES = 60;
const LIFT_UNITS = 1.5;
const STILL = 0;
const ONE_SHADOW = 1;
const NO_FALLS = 0;
const NONE = 0;
const FLOOR_TOP_UNITS = 0;
const PLATEAU_FLOOR_UNITS = 0.4;
const SURFACE_TOLERANCE_UNITS = 0.06;
const RADIUS_TOLERANCE_UNITS = 0.01;
const RAMP_START_Z = 0.4;
const RAMP_END_Z = 4.2;
const KEEP_GOING = false;
const UNLOCKED_LEVELS = ["first-roll", "lanes", "labyrinth", "ferries", "summit"];

function liftMarble(session: MarbleSession, units: number): void {
    new EntityQuery(session.world, [Marble, LocalPosition, Velocity]).stream({write: {position: LocalPosition, velocity: Velocity}}).consume(row => {
        row.position.y += units;
        row.velocity.yUnitsPerSecond = STILL;
    });
}

function horizontalGap(driver: MarbleDriver, shadow: ShadowSample): number {
    const marble = driver.marble();
    return Math.hypot(marble.x - shadow.x, marble.z - shadow.z);
}

function onSurface(shadow: ShadowSample, surfaceUnits: number, liftUnits: number): boolean {
    return Math.abs(shadow.y - surfaceUnits - liftUnits) < SURFACE_TOLERANCE_UNITS;
}

async function startLevel(session: MarbleSession, levelIndex: number): Promise<boolean> {
    const driver = session.driver;
    if (!await driver.titleLoaded()) return false;
    loadMarbleLevel(session.world, levelIndex);
    const loaded = await driver.levelLoaded();
    driver.step(SETTLE_FRAMES);
    return loaded;
}

async function checkFloorShadow(): Promise<void> {
    const session = await startCellsMarble(progressStore([], UNLOCKED_LEVELS));
    const driver = session.driver, config = driver.config.shadow;
    expect(await startLevel(session, FIRST_LEVEL), "the first level starts");
    const resting = shadowOf(session.world);
    expect(shadowCount(session.world) === ONE_SHADOW, `one blob shadow exists (${shadowCount(session.world)})`);
    expect(resting.shown && onSurface(resting, FLOOR_TOP_UNITS, config.liftUnits), `the shadow lies on the floor under the resting marble (y ${resting.y.toFixed(3)})`);
    expect(horizontalGap(driver, resting) < config.restRadiusUnits, `the shadow sits under the marble (${horizontalGap(driver, resting).toFixed(2)} units off)`);
    const padShadow = lerpPackedRgb(BLACK_RGB, driver.config.checkpointLitColor, config.contactShade);
    expect(resting.color === padShadow, `on the start pad the shadow darkens the pad colour, not the floor under it (#${resting.color.toString(16)})`);
    expect(Math.abs(resting.radiusUnits - config.restRadiusUnits) < RADIUS_TOLERANCE_UNITS && resting.level, `a resting marble casts a full-size level shadow (radius ${resting.radiusUnits.toFixed(2)})`);
    liftMarble(session, LIFT_UNITS);
    driver.step();
    const lifted = shadowOf(session.world);
    expect(lifted.shown && lifted.radiusUnits < resting.radiusUnits, `a raised marble casts a smaller shadow (${lifted.radiusUnits.toFixed(2)} < ${resting.radiusUnits.toFixed(2)})`);
    expect(brightnessOf(lifted.color) > brightnessOf(resting.color), "a raised marble casts a fainter shadow");
    expect(onSurface(lifted, FLOOR_TOP_UNITS, config.liftUnits), "the raised marble's shadow stays on the floor");
    driver.step(LANDING_FRAMES);
    expect(Math.abs(shadowOf(session.world).radiusUnits - config.restRadiusUnits) < RADIUS_TOLERANCE_UNITS, "the shadow grows back once the marble lands");
}

async function checkSummitShadow(): Promise<void> {
    const session = await startCellsMarble(progressStore([], UNLOCKED_LEVELS));
    const driver = session.driver, config = driver.config.shadow;
    expect(await startLevel(session, SUMMIT_LEVEL), "the summit starts");
    let tiltedOnRamp = NONE, highest = Number.NEGATIVE_INFINITY;
    const watchRamp = () => {
        const marble = driver.marble(), shadow = shadowOf(session.world);
        if (marble.z > RAMP_START_Z && marble.z < RAMP_END_Z && shadow.shown && !shadow.level) tiltedOnRamp++;
        if (shadow.shown) highest = Math.max(highest, shadow.y);
        return KEEP_GOING;
    };
    const climbed = playSummitToRamp(driver) && driver.follow(SUMMIT_UP_THE_RAMP, watchRamp);
    driver.release();
    driver.step(SETTLE_FRAMES);
    expect(climbed, "the bot climbs the ramp to the summit plateau");
    expect(tiltedOnRamp > NONE, `on the ramp the shadow tilts with the slope (${tiltedOnRamp} tilted frames)`);
    expect(highest > PLATEAU_FLOOR_UNITS - SURFACE_TOLERANCE_UNITS, `the shadow climbs the ramp with the marble (highest y ${highest.toFixed(2)})`);
    const plateau = shadowOf(session.world);
    expect(plateau.shown && onSurface(plateau, PLATEAU_FLOOR_UNITS, config.liftUnits), `on the plateau the shadow lies on the raised floor (y ${plateau.y.toFixed(2)})`);
    liftMarble(session, LIFT_UNITS);
    driver.step();
    const lifted = shadowOf(session.world);
    expect(lifted.shown && lifted.radiusUnits < plateau.radiusUnits, `above the plateau the shadow shrinks with height (${lifted.radiusUnits.toFixed(2)} < ${plateau.radiusUnits.toFixed(2)})`);
    expect(onSurface(lifted, PLATEAU_FLOOR_UNITS, config.liftUnits), "the raised marble's shadow stays on the plateau");
}

async function checkHoleHidesShadow(): Promise<void> {
    const session = await startCellsMarble(progressStore([], UNLOCKED_LEVELS));
    const driver = session.driver;
    expect(await startLevel(session, LABYRINTH_LEVEL), "the labyrinth starts");
    expect(playLabyrinthToMiddleCheckpoint(driver) && shadowOf(session.world).shown, "the marble reaches the middle checkpoint with its shadow");
    let hiddenWhileFalling = false;
    const watch = () => {
        if (driver.state.falls === NO_FALLS && driver.marble().y < FLOOR_TOP_UNITS && !shadowOf(session.world).shown) hiddenWhileFalling = true;
        return driver.state.falls > NO_FALLS;
    };
    driver.follow(LABYRINTH_INTO_HOLE, watch);
    driver.release();
    driver.stepUntil(watch);
    expect(driver.state.falls > NO_FALLS && hiddenWhileFalling, "over the hole the shadow disappears while the marble falls");
    driver.step(SETTLE_FRAMES);
    expect(shadowOf(session.world).shown, "the respawned marble casts its shadow again");
}

async function main(): Promise<void> {
    await checkFloorShadow();
    await checkSummitShadow();
    await checkHoleHidesShadow();
    finishMarbleTest("marble shadow");
}

void main();
