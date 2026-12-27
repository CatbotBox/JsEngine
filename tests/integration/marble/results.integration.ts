import {readFileSync} from "fs";
import {join} from "path";
import {EntityQuery} from "../../../src/engine/core";
import type {DebugWorld} from "../../../src/engine/core";
import {MASTER_BUS_INDEX} from "../../../src/engine/audio";
import {Key} from "../../../src/engine/input";
import {MS_PER_SECOND} from "../../../src/engine/math";
import {Color, resolveTextColorRgb} from "../../../src/engine/rendering";
import type {SpriteImage} from "../../../src/engine/rendering/2d";
import {formatHudText, UiImage, UiText} from "../../../src/engine/ui";
import {MarbleMedal, MarbleRecord, MarbleState} from "../../../demo/marble/generated/config";
import {bestDeltaTextOf} from "../../../demo/marble/scripts/bestDelta";
import {secondsText} from "../../../demo/marble/scripts/levels";
import {ResultEmblem, ResultLine, ResultText} from "../../../demo/marble/scripts/menuComponents";
import {FRAME_MS} from "../../support/marble/driver";
import {playFirstRoll} from "../../support/marble/levelRoutes";
import {fitsScreen, panelArea} from "../../support/marble/panels";
import {expect, finishMarbleTest, log} from "../../support/marble/report";
import {CELLS_SIZE, progressStore, startCellsMarble} from "../../support/marble/session";
import type {MarbleSession} from "../../support/marble/session";

const SOUNDS_DIRECTORY = join(__dirname, "..", "..", "..", "demo", "marble", "sounds");
const GOAL_SOUND = "goal.wav";
const MEDAL_SOUND = "medalWon.wav";
const NEW_BEST_SOUND = "newBest.wav";
const WAV_HEADER_BYTES = 44;
const WAV_BYTES_PER_SECOND_AT = 28;
const RESULTS_PANEL = "resultsPanel";
const FIRST_LEVEL = 0;
const NO_PLAYS = 0;
const ONE_PLAY = 1;
const SLOWER_BY_MS = 1500;
const FASTER_BY_MS = 800;
const TINY_DELTA_MS = 17;
const TINY_DELTA_TEXT = "0.02";
const SETTLE_FRAMES = 30;
const BEST_DELTA_WORDS = "on your best";

interface ShownEmblem {
    readonly image: SpriteImage | undefined;
    readonly tint: Color;
    readonly shown: boolean;
}

interface JinglePlays {
    readonly medal: number;
    readonly newBest: number;
}

function emblemOf(world: DebugWorld): ShownEmblem | undefined {
    let found: ShownEmblem | undefined;
    new EntityQuery(world, [ResultEmblem, UiImage]).stream({read: {image: UiImage}}, {includeEntity: true, includeDisabled: true}).consume(row => {
        found = {image: row.image.image, tint: row.image.tint, shown: world.entityManager.isEnabled(row.entity)};
    });
    return found;
}

function bestLineColor(world: DebugWorld): Color {
    let color = Number.NaN as Color;
    new EntityQuery(world, [ResultText, UiText]).stream({read: {line: ResultText, label: UiText}}).consume(row => {
        if (row.line.line === ResultLine.Best) color = resolveTextColorRgb(row.label.foreground, Color.BLACK);
    });
    return color;
}

function soundMs(file: string): number {
    const bytes = readFileSync(join(SOUNDS_DIRECTORY, file));
    return (bytes.length - WAV_HEADER_BYTES) / bytes.readUInt32LE(WAV_BYTES_PER_SECOND_AT) * MS_PER_SECOND;
}

function jinglePlays({hostCommands}: MarbleSession): JinglePlays {
    return {medal: hostCommands.playsOf(MEDAL_SOUND).length, newBest: hostCommands.playsOf(NEW_BEST_SOUND).length};
}

function playedSince(session: MarbleSession, before: JinglePlays): JinglePlays {
    const now = jinglePlays(session);
    return {medal: now.medal - before.medal, newBest: now.newBest - before.newBest};
}

function winAt({driver}: MarbleSession, wonAtMs: number): boolean {
    driver.observeSteps(() => {
        if (!driver.won) driver.state.elapsedMs = wonAtMs - FRAME_MS;
    });
    const won = playFirstRoll(driver);
    driver.stopObservingSteps();
    driver.release();
    return won && driver.won;
}

async function retry({driver}: MarbleSession): Promise<boolean> {
    driver.press(Key.R);
    return driver.levelLoaded();
}

function waitForSecondJingle({driver}: MarbleSession): void {
    driver.step(Math.ceil(driver.config.results.jingleGapMs / FRAME_MS) + SETTLE_FRAMES);
}

function checkEmblem(session: MarbleSession, medal: MarbleMedal): void {
    const config = session.driver.config, emblem = emblemOf(session.world);
    expect(session.driver.state.medal === medal && emblem !== undefined && emblem.shown && emblem.image !== undefined && emblem.image === config.medalEmblems[medal] && emblem.tint === resolveTextColorRgb(config.medalColors[medal], Color.WHITE),
        `the results show the ${medal} emblem in its colour`);
    expect(session.screen().includes(formatHudText(config.results.medalText, {medal: config.medalNames[medal]})), `the results name the ${medal} medal beside it`);
    checkPanelFits(session, medal);
}

function checkPanelFits(session: MarbleSession, label: string): void {
    expect(fitsScreen(panelArea(session.world, RESULTS_PANEL), CELLS_SIZE.columns, CELLS_SIZE.rows), `${label}: the results fit 80x24`);
}

function checkSoundLengths(session: MarbleSession): void {
    log("--- the jingles are short enough to follow the goal sound and each other");
    const {goalCelebration, results} = session.driver.config;
    expect(soundMs(GOAL_SOUND) <= goalCelebration.resultsDelayMs, `the goal sound (${soundMs(GOAL_SOUND).toFixed(0)} ms) ends before the results appear`);
    expect(soundMs(MEDAL_SOUND) <= results.jingleGapMs, `the medal jingle (${soundMs(MEDAL_SOUND).toFixed(0)} ms) ends before the new best jingle`);
}

async function checkResults(): Promise<void> {
    const session = await startCellsMarble(progressStore([], [])), {driver, hostCommands, world} = session;
    expect(await driver.startLevelFromTitle(FIRST_LEVEL), "the first level starts");
    const config = driver.config, race = config.ghostRace, times = config.levels[FIRST_LEVEL].medalTimes;
    checkSoundLengths(session);

    log("--- a first clear shows its medal and plays the medal jingle alone");
    expect(winAt(session, times.silverMs), "the bot clears the level in silver time");
    expect(jinglePlays(session).medal === NO_PLAYS, "no jingle plays over the goal sound");
    driver.awaitResults();
    waitForSecondJingle(session);
    checkEmblem(session, MarbleMedal.Silver);
    const firstJingles = jinglePlays(session);
    expect(firstJingles.medal === ONE_PLAY && firstJingles.newBest === NO_PLAYS, "a first clear plays the medal jingle once and no new best jingle");
    const jingle = hostCommands.latestPlayOf(MEDAL_SOUND), goal = hostCommands.latestPlayOf(GOAL_SOUND);
    expect(jingle !== undefined && jingle.bus === goal?.bus && jingle.bus !== MASTER_BUS_INDEX, "the jingle plays on the effects bus");
    expect(driver.state.record === MarbleRecord.FirstClear && !session.screen().includes(BEST_DELTA_WORDS), "a first clear compares with no best");
    const bestMs = driver.state.elapsedMs;

    log("--- a slower run is behind the best");
    expect(await retry(session) && winAt(session, bestMs + SLOWER_BY_MS), "the bot clears the level slower");
    const slowerMs = driver.state.elapsedMs;
    driver.awaitResults();
    waitForSecondJingle(session);
    checkEmblem(session, MarbleMedal.Bronze);
    const behind = formatHudText(config.results.bestDeltaText, {delta: formatHudText(race.behindText, {time: secondsText(slowerMs - bestMs)})});
    expect(session.screen().includes(behind) && bestLineColor(world) === resolveTextColorRgb(race.behindColor, Color.BLACK), `the results show "${behind}" in the behind colour`);
    expect(playedSince(session, firstJingles).newBest === NO_PLAYS, "a slower run plays no new best jingle");

    log("--- a faster run is ahead of the best and plays both jingles in turn");
    const beforeFaster = jinglePlays(session);
    expect(await retry(session) && winAt(session, times.goldMs - FASTER_BY_MS), "the bot clears the level in gold time");
    const fasterMs = driver.state.elapsedMs;
    driver.awaitResults();
    const early = playedSince(session, beforeFaster);
    expect(early.medal === ONE_PLAY && early.newBest === NO_PLAYS, "the medal jingle plays first, on its own");
    waitForSecondJingle(session);
    const late = playedSince(session, beforeFaster);
    expect(late.medal === ONE_PLAY && late.newBest === ONE_PLAY, "the new best jingle follows once");
    checkEmblem(session, MarbleMedal.Gold);
    const ahead = formatHudText(config.results.bestDeltaText, {delta: formatHudText(race.aheadText, {time: secondsText(bestMs - fasterMs)})});
    expect(session.screen().includes(ahead) && bestLineColor(world) === resolveTextColorRgb(race.aheadColor, Color.BLACK), `the results show "${ahead}" in the ahead colour`);

    log("--- leaving the results early drops the second jingle");
    const beforeLeaving = jinglePlays(session);
    expect(await retry(session) && winAt(session, times.goldMs - FASTER_BY_MS - FASTER_BY_MS), "the bot beats its best again");
    driver.awaitResults();
    expect(await retry(session), "R retries at once");
    waitForSecondJingle(session);
    expect(playedSince(session, beforeLeaving).newBest === NO_PLAYS, "the new best jingle does not play into the next run");

    log("--- a run without a medal shows no emblem and plays nothing");
    const beforeSlowest = jinglePlays(session);
    expect(winAt(session, times.bronzeMs + SLOWER_BY_MS), "the bot misses bronze");
    driver.awaitResults();
    waitForSecondJingle(session);
    const slowest = playedSince(session, beforeSlowest);
    expect(emblemOf(world)?.shown === false && session.screen().includes(config.results.noMedalText), "there is no emblem, only the no medal text");
    expect(slowest.medal === NO_PLAYS && slowest.newBest === NO_PLAYS, "no jingle plays");
    checkPanelFits(session, "no medal");

    log("--- emblems differ by shape, and small deltas stay readable");
    const {bronze, silver, gold} = config.medalEmblems;
    const patterns = [bronze, silver, gold].map(image => image?.rgba.join());
    expect(new Set(patterns).size === patterns.length && !patterns.includes(undefined), "the three emblems are different pictures");
    const state = Object.assign(new MarbleState(), {previousBestMs: bestMs, elapsedMs: bestMs});
    expect(bestDeltaTextOf(config, state) === config.results.bestTiedText, "an equal time is level with the best");
    state.elapsedMs = bestMs - TINY_DELTA_MS;
    expect(bestDeltaTextOf(config, state).includes(formatHudText(race.aheadText, {time: TINY_DELTA_TEXT})), `a frame faster shows hundredths ("${bestDeltaTextOf(config, state)}")`);
    world.stop();
}

async function main(): Promise<void> {
    await checkResults();
    finishMarbleTest("marble results");
}

void main();
