import {EntityQuery} from "../../../src/engine/core";
import type {DebugWorld} from "../../../src/engine/core";
import {Key} from "../../../src/engine/input";
import {Vec} from "../../../src/engine/math";
import {MemorySaveDataStore} from "../../../src/engine/saveData";
import {LocalPosition, LocalRotation} from "../../../src/engine/translation";
import {formatHudText} from "../../../src/engine/ui";
import {MarbleAttractRuns, MarblePhase} from "../../../demo/marble/generated/config";
import {attractPlaybackOf} from "../../../demo/marble/scripts/attractPlayback";
import {AttractMarble} from "../../../demo/marble/scripts/components";
import {ghostTrackOf, placeOnTrack} from "../../../demo/marble/scripts/ghostTrack";
import type {GhostTrack} from "../../../demo/marble/scripts/ghostTrack";
import {MarbleMenuAction, TitlePage} from "../../../demo/marble/scripts/menuComponents";
import {LEVEL_NUMBER_OFFSET} from "../../../demo/marble/scripts/levels";
import {FRAME_MS} from "../../support/marble/driver";
import {MARBLE_HINTS} from "../../support/marble/controlHints";
import {shadowOf} from "../../support/marble/effects";
import {fitsScreen, panelArea} from "../../support/marble/panels";
import {expect, finishMarbleTest, log} from "../../support/marble/report";
import {CELLS_SIZE, startCellsMarble, startPixelsMarble} from "../../support/marble/session";
import type {MarbleSession} from "../../support/marble/session";

const FIRST_LEVEL = 0;
const FIRST_RUN = 0;
const SECOND_RUN = 1;
const SAMPLE_EVERY_FRAMES = 90;
const SAMPLES = 6;
const POSITION_TOLERANCE_UNITS = 0.01;
const MOVED_UNITS = 0.5;
const SHADOW_NEAR_UNITS = 0.6;
const ROTATION_CHANGE = 0.05;
const EXTRA_FRAMES = 3;
const NO_QUITS = 0;
const WAKE_FRAMES = 2;
const ROTATION_COMPONENTS = 4;
const TITLE_PANEL = "titlePanel";
const NO_SPLITS = {};
const WITH_HIDDEN = {includeDisabled: true, includeEntity: true} as const;

interface AttractSample {
    readonly shown: boolean;
    readonly x: number;
    readonly y: number;
    readonly z: number;
    readonly rotation: readonly number[];
}

const NO_SAMPLE: AttractSample = {shown: false, x: Number.NaN, y: Number.NaN, z: Number.NaN, rotation: []};

function attractMarbleOf(world: DebugWorld): AttractSample {
    let found = NO_SAMPLE;
    new EntityQuery(world, [AttractMarble, LocalPosition, LocalRotation]).stream({read: {position: LocalPosition, rotation: LocalRotation}}, WITH_HIDDEN).consume(row => {
        const rotation: number[] = [];
        for (let i = 0; i < ROTATION_COMPONENTS; i++) rotation.push(Vec.get(row.rotation.xyzw, i));
        found = {shown: world.entityManager.isEnabled(row.entity), x: row.position.x, y: row.position.y, z: row.position.z, rotation};
    });
    return found;
}

function attractTracksOf(session: MarbleSession): GhostTrack[] {
    const runs = session.world.resources.get(MarbleAttractRuns).runs;
    return session.driver.config.attract.runNames.map(name => {
        const run = runs.find(candidate => candidate.name === name);
        const track = run === undefined ? undefined : ghostTrackOf({...run, splits: NO_SPLITS});
        if (track === undefined) throw new Error(`no attract run named ${name}`);
        return track;
    });
}

function framesUntilAttract(session: MarbleSession): number {
    return Math.ceil(session.driver.config.attract.startAfterMs / FRAME_MS) + EXTRA_FRAMES;
}

function rotationChange(first: readonly number[], second: readonly number[]): number {
    let change = 0;
    for (let i = 0; i < ROTATION_COMPONENTS; i++) change = Math.max(change, Math.abs(first[i] - second[i]));
    return change;
}

async function checkReplay(): Promise<void> {
    log("--- after a while on the title a recorded run rolls over the board, and any key wakes the title");
    const session = await startCellsMarble(new MemorySaveDataStore()), {driver, world} = session;
    expect(await driver.titleLoaded(), "the game opens on the title");
    const attract = attractPlaybackOf(world), tracks = attractTracksOf(session);
    expect(tracks.length === driver.config.attract.runNames.length && tracks.length > SECOND_RUN, `the config names ${tracks.length} recorded runs`);
    driver.step(Math.floor((driver.config.attract.startAfterMs - attract.idleMs) / FRAME_MS) - EXTRA_FRAMES);
    expect(!attract.playing && !attractMarbleOf(world).shown, "nothing replays before the idle time");
    driver.step(EXTRA_FRAMES + EXTRA_FRAMES);
    expect(attract.playing && attract.runIndex === FIRST_RUN && attractMarbleOf(world).shown, "the first recorded run starts once the title is idle");
    const wakeHint = MARBLE_HINTS.attract.keys;
    let text = session.screen();
    const playDetail = formatHudText(driver.config.title.playDetailText, {number: FIRST_LEVEL + LEVEL_NUMBER_OFFSET, name: driver.config.levels[FIRST_LEVEL].name});
    expect(text.includes(wakeHint) && !text.includes(playDetail) && !text.includes(driver.config.title.playLabel), "the title panel folds to its heading and a wake hint");
    expect(fitsScreen(panelArea(world, TITLE_PANEL), CELLS_SIZE.columns, CELLS_SIZE.rows), "the folded panel lies inside 80x24");
    const expected = Vec.alloc3();
    let previous = attractMarbleOf(world), travelled = 0, rolled = 0, matched = true, shadowNear = true;
    for (let sample = 0; sample < SAMPLES; sample++) {
        driver.step(SAMPLE_EVERY_FRAMES);
        const shown = attractMarbleOf(world), shadow = shadowOf(world);
        placeOnTrack(tracks[attract.runIndex], attract.runMs, expected);
        const offBy = Math.hypot(shown.x - Vec.x(expected), shown.y - Vec.y(expected), shown.z - Vec.z(expected));
        log(`     ${attract.runMs.toFixed()} ms: at ${shown.x.toFixed(2)}, ${shown.z.toFixed(2)}, ${offBy.toFixed(4)} off the recording, shadow ${shadow.shown ? `at ${shadow.x.toFixed(2)}, ${shadow.z.toFixed(2)}` : "hidden"}`);
        matched &&= offBy < POSITION_TOLERANCE_UNITS;
        shadowNear &&= shadow.shown && Math.hypot(shadow.x - shown.x, shadow.z - shown.z) < SHADOW_NEAR_UNITS;
        travelled += Math.hypot(shown.x - previous.x, shown.z - previous.z);
        rolled = Math.max(rolled, rotationChange(shown.rotation, previous.rotation));
        previous = shown;
    }
    expect(matched, "the marble follows the recording at every sampled time");
    expect(travelled > MOVED_UNITS, `the marble travels across the board (${travelled.toFixed(2)} units)`);
    expect(rolled > ROTATION_CHANGE, "the marble rolls as it moves");
    expect(shadowNear, "the blob shadow lies under the replayed marble");

    const config = driver.config.attract;
    const firstRunFrames = Math.ceil((tracks[FIRST_RUN].durationMs + config.holdAtGoalMs - attract.runMs) / FRAME_MS) + EXTRA_FRAMES;
    driver.step(firstRunFrames);
    expect(attract.playing && attract.runIndex === SECOND_RUN, "the second recorded run follows the first");
    const secondRunFrames = Math.ceil((tracks[SECOND_RUN].durationMs + config.holdAtGoalMs - attract.runMs) / FRAME_MS) + EXTRA_FRAMES;
    driver.step(secondRunFrames);
    expect(attract.playing && attract.runIndex === FIRST_RUN, "the replay loops back to the first run");

    driver.tap(Key.Escape);
    driver.step(WAKE_FRAMES);
    text = session.screen();
    expect(!attract.playing && !attractMarbleOf(world).shown && session.platform.quitCount === NO_QUITS, "Esc during the replay wakes the title without quitting");
    expect(text.includes(playDetail) && text.includes(driver.config.title.playLabel) && !text.includes(wakeHint), "the whole title panel comes back");
    expect(driver.focusedButton()?.action === MarbleMenuAction.Play, `Play, focused before the replay, is focused again (${driver.focusedButton()?.action})`);
    driver.step(framesUntilAttract(session));
    expect(attract.playing && attract.runIndex === SECOND_RUN, "the next replay goes on with the following run");
    driver.tap(Key.Enter);
    driver.step(WAKE_FRAMES);
    expect(!attract.playing && driver.state.phase === MarblePhase.Title, "Enter during the replay only wakes the title");
    driver.press(Key.Enter);
    expect(await driver.levelLoaded() && driver.state.levelIndex === FIRST_LEVEL, "Enter after waking plays the first level");
    expect(!attractMarbleOf(world).shown, "no replayed marble is left on the level");
    world.stop();
}

async function checkReplayOverLevels(): Promise<void> {
    log("--- the replay also starts over the Levels page and wakes back to it");
    const session = await startCellsMarble(new MemorySaveDataStore()), {driver, world} = session;
    expect(await driver.titleLoaded() && driver.openLevelsPage(), "the Levels page opens");
    const attract = attractPlaybackOf(world), firstRow = driver.config.levels[FIRST_LEVEL].name;
    driver.step(framesUntilAttract(session));
    const wakeHint = MARBLE_HINTS.attract.keys;
    let text = session.screen();
    expect(attract.playing && text.includes(wakeHint) && !text.includes(firstRow), "the Levels page folds away for the replay");
    expect(fitsScreen(panelArea(world, TITLE_PANEL), CELLS_SIZE.columns, CELLS_SIZE.rows), "the folded panel lies inside 80x24");
    driver.tap(Key.Escape);
    driver.step(WAKE_FRAMES);
    text = session.screen();
    const focused = driver.focusedButton();
    expect(!attract.playing && driver.titlePage() === TitlePage.Levels && text.includes(firstRow) && text.includes(MARBLE_HINTS.levels.keys), "Esc wakes the title back on the Levels page");
    expect(focused?.action === MarbleMenuAction.StartLevel && focused.levelIndex === FIRST_LEVEL && session.platform.quitCount === NO_QUITS, "the level focused before the replay is focused again");
    world.stop();
}

async function checkPixels(): Promise<void> {
    log("--- the replay draws on pixels too");
    const session = await startPixelsMarble(new MemorySaveDataStore()), {driver, world} = session;
    expect(await driver.titleLoaded(), "the pixels title opens");
    driver.step(framesUntilAttract(session) + SAMPLE_EVERY_FRAMES);
    expect(attractPlaybackOf(world).playing && attractMarbleOf(world).shown && shadowOf(world).shown, "the replayed marble and its shadow show on pixels");
    driver.tap(Key.Down);
    driver.step(WAKE_FRAMES);
    expect(!attractPlaybackOf(world).playing && !attractMarbleOf(world).shown, "a key wakes the pixels title");
    world.stop();
}

async function main(): Promise<void> {
    await checkReplay();
    await checkReplayOverLevels();
    await checkPixels();
    finishMarbleTest("marble attract");
}

void main();
