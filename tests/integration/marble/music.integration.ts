import {MASTER_BUS_INDEX} from "../../../src/engine/audio";
import {Key} from "../../../src/engine/input";
import {MarbleMenuAction} from "../../../demo/marble/scripts/menuComponents";
import {FRAME_MS} from "../../support/marble/driver";
import type {MarbleDriver} from "../../support/marble/driver";
import type {MarbleHostCommandLog, Play} from "../../support/marble/hostCommandLog";
import {playFirstRoll} from "../../support/marble/levelRoutes";
import {expect, finishMarbleTest, log} from "../../support/marble/report";
import {progressStore, startCellsMarble} from "../../support/marble/session";

const TITLE_MUSIC = "musicTitle.wav";
const PLAY_MUSIC = "musicPlay.wav";
const ROLL_SOUND = "roll.wav";
const GOAL_SOUND = "goal.wav";
const FIRST_LEVEL = 0;
const ONE_PLAY = 1;
const TWO_PLAYS = 2;
const SILENT = 0;
const FULL_VOLUME = 1;
const EXTRA_FRAMES = 2;
const ROLL_FRAMES = 30;
const GAIN_TOLERANCE = 1e-9;
const ROLL_KEYS: readonly Key[] = [Key.W];

function closeTo(value: number, expected: number): boolean {
    return Math.abs(value - expected) < GAIN_TOLERANCE;
}

function rising(gains: readonly number[]): boolean {
    return gains.every((gain, index) => index === 0 || gain >= gains[index - 1]);
}

function falling(gains: readonly number[]): boolean {
    return gains.every((gain, index) => index === 0 || gain <= gains[index - 1]);
}

function fadedOutAndStopped(hostCommands: MarbleHostCommandLog, play: Play, gainsBeforeFade: number, fadeMs: number): boolean {
    const gains = hostCommands.gainsOf(play.voice);
    return hostCommands.isStopped(play.voice) && gains[gains.length - 1] <= FRAME_MS / fadeMs + GAIN_TOLERANCE && falling(gains.slice(gainsBeforeFade));
}

function stepMs(driver: MarbleDriver, ms: number): void {
    driver.step(Math.ceil(ms / FRAME_MS) + EXTRA_FRAMES);
}

function checkTitleLoop(driver: MarbleDriver, hostCommands: MarbleHostCommandLog): Play | undefined {
    const music = driver.config.music;
    const title = hostCommands.latestPlayOf(TITLE_MUSIC);
    expect(hostCommands.playsOf(TITLE_MUSIC).length === ONE_PLAY && title !== undefined && title.loop && title.gain === SILENT && hostCommands.playsOf(PLAY_MUSIC).length === SILENT,
        `the title starts one looping title track from silence and no play track (${hostCommands.playsOf(TITLE_MUSIC).length} title plays)`);
    if (title === undefined) return undefined;
    expect(title.bus !== MASTER_BUS_INDEX, `the title track plays on the music bus, not the master (bus ${title.bus})`);
    stepMs(driver, music.crossfadeMs);
    expect(closeTo(hostCommands.gainOf(title.voice), FULL_VOLUME) && rising(hostCommands.gainsOf(title.voice)), `the title track fades in to full volume within ${music.crossfadeMs} ms (${hostCommands.gainOf(title.voice)})`);
    return title;
}

async function checkPlayLoop(driver: MarbleDriver, hostCommands: MarbleHostCommandLog, title: Play): Promise<Play | undefined> {
    const music = driver.config.music;
    const titleGainsBeforeFade = hostCommands.gainsOf(title.voice).length;
    expect(await driver.startLevelFromTitle(FIRST_LEVEL), "the first level starts from the title");
    const play = hostCommands.latestPlayOf(PLAY_MUSIC);
    expect(play !== undefined && play.loop && play.bus === title.bus && !hostCommands.isStopped(title.voice), "starting a level starts the looping play track on the music bus while the title track fades out");
    if (play === undefined) return undefined;
    stepMs(driver, music.crossfadeMs);
    expect(fadedOutAndStopped(hostCommands, title, titleGainsBeforeFade, music.crossfadeMs), "the title track fades out to silence and stops");
    expect(closeTo(hostCommands.gainOf(play.voice), FULL_VOLUME) && rising(hostCommands.gainsOf(play.voice)), `the play track fades in to full volume (${hostCommands.gainOf(play.voice)})`);
    driver.hold(ROLL_KEYS);
    driver.step(ROLL_FRAMES);
    driver.release();
    const roll = hostCommands.latestPlayOf(ROLL_SOUND);
    expect(roll !== undefined && roll.bus !== MASTER_BUS_INDEX && roll.bus !== play.bus, `sound effects play on their own bus (roll on ${roll?.bus}, music on ${play.bus})`);
    return play;
}

function checkPauseDuck(driver: MarbleDriver, hostCommands: MarbleHostCommandLog, play: Play): void {
    const music = driver.config.music;
    driver.press(Key.Escape);
    stepMs(driver, music.duckMs);
    expect(driver.state.paused && closeTo(hostCommands.gainOf(play.voice), music.pausedVolume) && !hostCommands.isStopped(play.voice), `pausing ducks the play track to ${music.pausedVolume} (${hostCommands.gainOf(play.voice)})`);
    driver.press(Key.Escape);
    stepMs(driver, music.duckMs);
    expect(!driver.state.paused && closeTo(hostCommands.gainOf(play.voice), FULL_VOLUME), `resuming brings the play track back to full volume (${hostCommands.gainOf(play.voice)})`);
}

async function checkRestartKeepsTrack(driver: MarbleDriver, hostCommands: MarbleHostCommandLog, play: Play): Promise<void> {
    driver.press(Key.R);
    expect(await driver.levelLoaded(), "R restarts the level");
    driver.step(EXTRA_FRAMES);
    expect(hostCommands.playsOf(PLAY_MUSIC).length === ONE_PLAY && !hostCommands.isStopped(play.voice) && closeTo(hostCommands.gainOf(play.voice), FULL_VOLUME), "restarting the level keeps the same play track going");
}

async function checkResultsAndLevelSelect(driver: MarbleDriver, hostCommands: MarbleHostCommandLog, play: Play): Promise<void> {
    const music = driver.config.music;
    expect(playFirstRoll(driver) && driver.won, "the first level is won");
    driver.release();
    stepMs(driver, music.duckMs);
    expect(hostCommands.playsOf(GOAL_SOUND).length === ONE_PLAY && closeTo(hostCommands.gainOf(play.voice), music.resultsVolume), `the results lower the play track to ${music.resultsVolume} under the goal jingle (${hostCommands.gainOf(play.voice)})`);
    driver.awaitResults();
    const playGainsBeforeFade = hostCommands.gainsOf(play.voice).length;
    driver.click(driver.button(MarbleMenuAction.LevelSelect));
    expect(await driver.titleLoaded(), "Level select on the results returns to the title");
    const title = hostCommands.latestPlayOf(TITLE_MUSIC);
    expect(hostCommands.playsOf(TITLE_MUSIC).length === TWO_PLAYS && title !== undefined && title.loop, "the level select starts the title track again");
    stepMs(driver, music.crossfadeMs);
    expect(fadedOutAndStopped(hostCommands, play, playGainsBeforeFade, music.crossfadeMs) && title !== undefined && closeTo(hostCommands.gainOf(title.voice), FULL_VOLUME), "the play track crossfades back into the title track");
}

async function checkPauseLevelSelect(driver: MarbleDriver, hostCommands: MarbleHostCommandLog): Promise<void> {
    const music = driver.config.music;
    expect(await driver.startLevelFromTitle(FIRST_LEVEL), "the first level starts again");
    stepMs(driver, music.crossfadeMs);
    const play = hostCommands.latestPlayOf(PLAY_MUSIC);
    expect(hostCommands.playsOf(PLAY_MUSIC).length === TWO_PLAYS && play !== undefined && closeTo(hostCommands.gainOf(play.voice), FULL_VOLUME), "a second level start starts a fresh play track");
    driver.press(Key.Escape);
    driver.settleMenu();
    const gainsBeforeFade = play === undefined ? SILENT : hostCommands.gainsOf(play.voice).length;
    driver.click(driver.button(MarbleMenuAction.LevelSelect));
    expect(await driver.titleLoaded(), "Level select on the pause menu returns to the title");
    stepMs(driver, music.crossfadeMs);
    const title = hostCommands.latestPlayOf(TITLE_MUSIC);
    expect(play !== undefined && fadedOutAndStopped(hostCommands, play, gainsBeforeFade, music.crossfadeMs) && hostCommands.playsOf(TITLE_MUSIC).length === TWO_PLAYS + ONE_PLAY && title !== undefined && closeTo(hostCommands.gainOf(title.voice), FULL_VOLUME),
        "leaving through the pause menu fades the ducked play track out and brings the title track back to full volume");
}

async function main(): Promise<void> {
    log("--- marble music follows the title, the levels, the pause menu and the results");
    const session = await startCellsMarble(progressStore([], []));
    const {driver, hostCommands} = session;
    expect(await driver.titleLoaded(), "the game opens on the title");
    const title = checkTitleLoop(driver, hostCommands);
    const play = title === undefined ? undefined : await checkPlayLoop(driver, hostCommands, title);
    if (play !== undefined) {
        checkPauseDuck(driver, hostCommands, play);
        await checkRestartKeepsTrack(driver, hostCommands, play);
        await checkResultsAndLevelSelect(driver, hostCommands, play);
        await checkPauseLevelSelect(driver, hostCommands);
    }
    session.world.stop();
    finishMarbleTest("marble music");
}

void main();
