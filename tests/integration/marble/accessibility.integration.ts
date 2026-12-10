import {Key} from "../../../src/engine/input";
import {Quaternions, Vec} from "../../../src/engine/math";
import type {MemorySaveDataStore} from "../../../src/engine/saveData";
import {MarbleSettings} from "../../../demo/marble/generated/config";
import {MarbleMenuAction} from "../../../demo/marble/scripts/menuComponents";
import {PROGRESS_DOCUMENT} from "../../../demo/marble/scripts/saveDocument";
import {loadMarbleLevel} from "../../../demo/marble/scripts/sceneFlow";
import {settingRowOf} from "../../../demo/marble/scripts/settingsDisplay";
import {MarbleSetting} from "../../../demo/marble/scripts/settingsComponents";
import {startShake} from "../../../demo/marble/scripts/viewShake";
import type {MarbleDriver, Waypoint} from "../../support/marble/driver";
import {bumperColorOf, goalPadColor, markerColorsOf, pivotRotation, sparkleCount} from "../../support/marble/effects";
import {LANES_INTO_THE_LEFT_RAIL, playFirstRoll} from "../../support/marble/levelRoutes";
import {expect, finishMarbleTest, log} from "../../support/marble/report";
import {progressStore, startCellsMarble} from "../../support/marble/session";
import type {MarbleSession} from "../../support/marble/session";

const FIRST_ROLL_LEVEL = 0;
const LANES_LEVEL = 1;
const BUMPER_ALLEY_LEVEL = 5;
const UNLOCKED_LEVELS = ["lanes", "bumper-alley"];
const NO_SHAKE = 0;
const NO_SHAKE_PERCENT = 0;
const NO_YAW_RAD = 0;
const NO_PLAYS = 0;
const PITCH_THEN_ROLL = "XYZ";
const ROTATION_TOLERANCE = 1e-6;
const SETTLE_FRAMES = 10;
const AFTER_HIT_FRAMES = 20;
const BUMP_SOUND = "bump.wav";
const BUMPER_SOUND = "bumper.wav";
const BUMPER_NAME = "bumperSouthA";
const BUMPER_AT: Waypoint = [-1.8, -3.85];
const NOTHING_FOCUSED = "nothing";
const NO_ROW = "no row";
const MAX_CELEBRATION_FRAMES = 600;

interface SavedSettingsDocument {
    readonly version: number;
    readonly data: {readonly settings: Record<string, unknown> | null};
}

function focusedSetting(session: MarbleSession): string {
    const button = session.driver.focusedButton();
    if (button?.action !== MarbleMenuAction.AdjustSetting) return button?.action ?? NOTHING_FOCUSED;
    return settingRowOf(session.world.entityManager, session.driver.focusedEntity())?.setting ?? NO_ROW;
}

function sameRotation(first: readonly number[], second: readonly number[]): boolean {
    return first.length === second.length && first.every((value, i) => Math.abs(value - second[i]) < ROTATION_TOLERANCE);
}

function unshakenRotation(driver: MarbleDriver): readonly number[] {
    const state = driver.state;
    const rotation = Quaternions.eulerToQuatInto(Vec.alloc4(), Vec.alloc3(-state.tiltForwardRad, NO_YAW_RAD, state.tiltRightRad), PITCH_THEN_ROLL);
    return [Vec.x(rotation), Vec.y(rotation), Vec.z(rotation), Vec.w(rotation)];
}

async function savedSettings(session: MarbleSession, store: MemorySaveDataStore): Promise<SavedSettingsDocument | undefined> {
    await session.saveData.flush();
    const text = store.texts.get(PROGRESS_DOCUMENT.key);
    return text === undefined ? undefined : JSON.parse(text) as SavedSettingsDocument;
}

async function checkSettingsSaved(store: MemorySaveDataStore): Promise<void> {
    log("--- screen shake and effects are settings, saved with the others");
    const session = await startCellsMarble(store), {driver} = session, settings = session.world.resources.get(MarbleSettings);
    const ranges = driver.config.settingRanges, texts = driver.config.settingsTexts;
    expect(await driver.titleLoaded(), "the title loads");
    expect(settings.screenShakePercent === ranges.screenShakePercent.max && settings.fullEffects, "shake starts full and effects start full");
    while (driver.focusedButton()?.action !== MarbleMenuAction.OpenSettings) driver.press(Key.Down);
    driver.press(Key.Enter);
    driver.settleMenu();
    while (focusedSetting(session) !== MarbleSetting.ScreenShake) driver.press(Key.Down);
    for (let percent = ranges.screenShakePercent.max; percent > ranges.screenShakePercent.min; percent -= ranges.screenShakePercent.step) driver.press(Key.Left);
    driver.press(Key.Left);
    expect(settings.screenShakePercent === NO_SHAKE_PERCENT, `Left turns the screen shake down to ${settings.screenShakePercent}%`);
    driver.press(Key.Down);
    driver.press(Key.Enter);
    expect(focusedSetting(session) === MarbleSetting.Effects && !settings.fullEffects && session.screen().includes(texts.reducedEffectsText), "Enter on Effects switches to reduced effects");
    driver.press(Key.Escape);
    driver.settleMenu();
    const saved = await savedSettings(session, store);
    expect(saved?.version === PROGRESS_DOCUMENT.version && saved.data.settings?.screenShakePercent === NO_SHAKE_PERCENT && saved.data.settings?.fullEffects === false,
        `both are saved (${JSON.stringify(saved?.data.settings)})`);
    session.world.stop();
}

async function checkNoShake(session: MarbleSession): Promise<void> {
    log("--- with the shake off a hard bump leaves the view still");
    const {driver, world} = session;
    loadMarbleLevel(world, LANES_LEVEL);
    expect(await driver.levelLoaded(), "Lanes starts");
    driver.step(SETTLE_FRAMES);
    let mostShakeMs = NO_SHAKE, viewStill = true;
    const bumped = driver.follow(LANES_INTO_THE_LEFT_RAIL, () => {
        mostShakeMs = Math.max(mostShakeMs, driver.state.shakeRemainingMs);
        if (!sameRotation(pivotRotation(world), unshakenRotation(driver))) viewStill = false;
        return session.hostCommands.playsOf(BUMP_SOUND).length > NO_PLAYS;
    });
    driver.release();
    driver.step();
    expect(bumped, "the marble rolls hard into the rail with a bump sound");
    expect(mostShakeMs === NO_SHAKE && driver.state.shakeAmplitudeRad === NO_SHAKE && viewStill && sameRotation(pivotRotation(world), unshakenRotation(driver)), `the view never shakes (${mostShakeMs} ms)`);
    startShake(world, driver.config.viewShake.bump);
    expect(driver.state.shakeRemainingMs === NO_SHAKE, "a direct kick starts no shake either");
}

async function checkReducedBumper(session: MarbleSession): Promise<void> {
    log("--- reduced effects keep a bumper from flashing");
    const {driver, world} = session, tuning = driver.config.bumpers;
    loadMarbleLevel(world, BUMPER_ALLEY_LEVEL);
    expect(await driver.levelLoaded(), "Bumper Alley starts");
    const [bumperX, bumperZ] = BUMPER_AT;
    let flashed = false;
    const hit = driver.steerUntil(() => bumperX, () => bumperZ, () => session.hostCommands.playsOf(BUMPER_SOUND).length > NO_PLAYS);
    driver.release();
    for (let frame = 0; frame < AFTER_HIT_FRAMES; frame++) {
        if (bumperColorOf(world, BUMPER_NAME) !== tuning.color) flashed = true;
        driver.step();
    }
    expect(hit && !flashed, "the bumper keeps its colour on the hit");
    expect(driver.state.shakeRemainingMs === NO_SHAKE, "the bumper kick does not shake the view");
}

async function checkReducedCelebration(session: MarbleSession): Promise<void> {
    log("--- reduced effects: fewer sparkles, no checkpoint flash, no goal pulse");
    const {driver, world} = session, config = driver.config, celebration = config.goalCelebration;
    const reducedCount = Math.round(celebration.burst.count * config.reducedEffects.sparkleFraction);
    loadMarbleLevel(world, FIRST_ROLL_LEVEL);
    expect(await driver.levelLoaded(), "First Roll starts");
    driver.state.padFlashRemainingMs = config.checkpointFlash.flashMs;
    driver.step();
    expect(driver.state.padFlashRemainingMs > NO_SHAKE && markerColorsOf(world).includes(config.checkpointLitColor), "a lit pad shows its plain lit colour while a flash would run");
    expect(playFirstRoll(driver) && driver.won, "First Roll is won");
    driver.release();
    driver.step();
    expect(sparkleCount(world) === reducedCount && reducedCount < celebration.burst.count, `the goal bursts into ${sparkleCount(world)} sparkles instead of ${celebration.burst.count}`);
    let pulsed = false;
    for (let frame = 0; frame < MAX_CELEBRATION_FRAMES && driver.won; frame++) {
        if (goalPadColor(world) !== celebration.padColor) pulsed = true;
        driver.step();
    }
    expect(!pulsed, "the goal pad does not pulse");
}

async function main(): Promise<void> {
    const store = progressStore([], UNLOCKED_LEVELS);
    await checkSettingsSaved(store);
    const session = await startCellsMarble(store), settings = session.world.resources.get(MarbleSettings);
    expect(await session.driver.titleLoaded(), "the restarted game opens on the title");
    expect(settings.screenShakePercent === NO_SHAKE_PERCENT && !settings.fullEffects, "the saved shake and effects apply on start");
    await checkNoShake(session);
    await checkReducedBumper(session);
    await checkReducedCelebration(session);
    session.world.stop();
    finishMarbleTest("marble accessibility");
}

void main();
