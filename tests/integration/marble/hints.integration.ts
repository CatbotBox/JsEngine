import {GamepadAxis, GamepadButton, Key, TOUCH_CONTROLS_PAD} from "../../../src/engine/input";
import type {MemorySaveDataStore} from "../../../src/engine/saveData";
import type {HintText, MarbleConfig} from "../../../demo/marble/generated/config";
import {TitlePage} from "../../../demo/marble/scripts/menuComponents";
import {loadMarbleLevel} from "../../../demo/marble/scripts/sceneFlow";
import type {MarbleDriver} from "../../support/marble/driver";
import {MARBLE_HINTS} from "../../support/marble/controlHints";
import {playFirstRoll} from "../../support/marble/levelRoutes";
import {panelArea} from "../../support/marble/panels";
import {expect, finishMarbleTest, log} from "../../support/marble/report";
import {CELLS_SIZE, progressStore, record, startCellsMarble} from "../../support/marble/session";
import type {MarbleSession} from "../../support/marble/session";

const FIRST_LEVEL = 0;
const SECOND_LEVEL = 1;
const NO_BANNER = "";
const INTRO_MOST_COLUMNS = 45;
const CLEARED_LEVEL_MS = 30000;
const NO_FALLS = 0;
const EMPTY_SPOT_X = 0;
const EMPTY_SPOT_Y = 12;
const STICK_DRIFT = 0.1;
const STICK_AT_REST = 0;
const LINE_BREAK = "\n";
const UNUSED_PAD_BUTTON = GamepadButton.RightStick;
const DEVICES = ["keys", "pad", "touch"] as const;
const TITLE_PANEL = "titlePanel";

type HintDevice = typeof DEVICES[number];

function showsOnly(session: MarbleSession, hint: HintText, device: HintDevice): boolean {
    const text = session.screen();
    return text.includes(hint[device]) && DEVICES.every(other => other === device || hint[other] === hint[device] || !text.includes(hint[other]));
}

function fitsWidth(hint: HintText): boolean {
    return DEVICES.every(device => hint[device].length > 0 && hint[device].length < CELLS_SIZE.columns && !hint[device].includes(LINE_BREAK));
}

function touchEmptySpot(driver: MarbleDriver): void {
    driver.touchAt(EMPTY_SPOT_X, EMPTY_SPOT_Y);
}

async function checkTitleHints(session: MarbleSession): Promise<void> {
    log("--- the title hint follows the last device");
    const {driver} = session;
    expect([...Object.values(MARBLE_HINTS), driver.config.hints.start].every(fitsWidth), "every hint has keys, pad and touch text on one line that fits 80 columns");
    expect(await driver.titleLoaded(), "the game opens on the title");
    expect(showsOnly(session, MARBLE_HINTS.title, "keys"), `the title starts with the key hint ("${MARBLE_HINTS.title.keys}")`);
    const keysWidth = panelArea(session.world, TITLE_PANEL).width;
    driver.connectPad();
    driver.tiltStick(GamepadAxis.LeftY, STICK_DRIFT);
    driver.tiltStick(GamepadAxis.LeftY, STICK_AT_REST);
    driver.step();
    expect(showsOnly(session, MARBLE_HINTS.title, "keys"), "connecting a pad and a stick drift under the deadzone keep the key hint");
    driver.tapPad(GamepadButton.DPadDown);
    expect(showsOnly(session, MARBLE_HINTS.title, "pad"), `a D-pad press switches the title to the pad hint ("${MARBLE_HINTS.title.pad}")`);
    expect(panelArea(session.world, TITLE_PANEL).width === keysWidth, `the title panel keeps its width with the pad hint (${panelArea(session.world, TITLE_PANEL).width} vs ${keysWidth})`);
    driver.tapPad(UNUSED_PAD_BUTTON, TOUCH_CONTROLS_PAD);
    expect(showsOnly(session, MARBLE_HINTS.title, "touch"), `a touch control press switches the title to the touch hint ("${MARBLE_HINTS.title.touch}")`);
    expect(panelArea(session.world, TITLE_PANEL).width === keysWidth, "the title panel keeps its width with the touch hint");
    driver.press(Key.Up);
    expect(showsOnly(session, MARBLE_HINTS.title, "keys"), "a key press switches the title back to the key hint");

    log("--- the Levels page has its own hint, following the last device too");
    expect(driver.openLevelsPage() && driver.openFrontPage(), "Esc leaves the Levels page with Levels focused");
    touchEmptySpot(driver);
    expect(driver.titlePage() === TitlePage.Front && showsOnly(session, MARBLE_HINTS.title, "touch"), "a tap outside the front page buttons doesn't press the focused Levels");
    expect(driver.openLevelsPage(), "Enter does");
    driver.press(Key.Up);
    expect(showsOnly(session, MARBLE_HINTS.levels, "keys") && !session.screen().includes(MARBLE_HINTS.title.keys), `the Levels page swaps in its key hint ("${MARBLE_HINTS.levels.keys}")`);
    const levelsWidth = panelArea(session.world, TITLE_PANEL).width;
    driver.tapPad(GamepadButton.DPadDown);
    expect(showsOnly(session, MARBLE_HINTS.levels, "pad"), `a D-pad press switches the Levels page to the pad hint ("${MARBLE_HINTS.levels.pad}")`);
    expect(panelArea(session.world, TITLE_PANEL).width === levelsWidth, `the Levels page keeps its width with the pad hint (${panelArea(session.world, TITLE_PANEL).width} vs ${levelsWidth})`);
    touchEmptySpot(driver);
    expect(showsOnly(session, MARBLE_HINTS.levels, "touch"), `a touch switches the Levels page to the touch hint ("${MARBLE_HINTS.levels.touch}")`);
    expect(driver.onTitle && driver.titlePage() === TitlePage.Levels, "a tap outside the level rows starts no level");
    expect(panelArea(session.world, TITLE_PANEL).width === levelsWidth, "the Levels page keeps its width with the touch hint");
    driver.press(Key.Up);
    expect(showsOnly(session, MARBLE_HINTS.levels, "keys"), "a key press switches the Levels page back to the key hint");
    expect(driver.openFrontPage() && showsOnly(session, MARBLE_HINTS.title, "keys"), "back on the front page its own hint returns");
}

async function checkPlayHints(session: MarbleSession): Promise<void> {
    log("--- the HUD help line and the start banner follow the last device");
    const {driver} = session;
    expect(await driver.startLevelFromTitle(FIRST_LEVEL), "the first level starts");
    driver.step();
    expect(showsOnly(session, MARBLE_HINTS.help, "keys") && showsOnly(session, driver.config.hints.start, "keys"), `the level starts with key hints ("${MARBLE_HINTS.help.keys}")`);
    driver.tapPad(UNUSED_PAD_BUTTON);
    expect(showsOnly(session, MARBLE_HINTS.help, "pad") && showsOnly(session, driver.config.hints.start, "pad"), `a pad button switches the help line and banner to the pad ("${MARBLE_HINTS.help.pad}")`);
    touchEmptySpot(driver);
    expect(showsOnly(session, MARBLE_HINTS.help, "touch") && showsOnly(session, driver.config.hints.start, "touch"), `a touch switches them to touch ("${MARBLE_HINTS.help.touch}")`);
    driver.press(Key.Escape);
    driver.settleMenu();
    expect(driver.state.paused && showsOnly(session, MARBLE_HINTS.pause, "keys"), `Esc pauses and the pause footer names keys ("${MARBLE_HINTS.pause.keys}")`);
    expect(!session.screen().includes(MARBLE_HINTS.help.keys), "the HUD help line hides while paused");
    driver.tapPad(UNUSED_PAD_BUTTON);
    expect(showsOnly(session, MARBLE_HINTS.pause, "pad"), `a pad button switches the pause footer to the pad ("${MARBLE_HINTS.pause.pad}")`);
    driver.tapPad(GamepadButton.Start);
    expect(!driver.state.paused, "Start resumes");
    driver.connectTouchControls();
    driver.tapPad(GamepadButton.Start, TOUCH_CONTROLS_PAD);
    driver.settleMenu();
    expect(driver.state.paused && showsOnly(session, MARBLE_HINTS.pause, "touch"), `the touch PAUSE button pauses and the footer names touch ("${MARBLE_HINTS.pause.touch}")`);
    driver.press(Key.Escape);
    expect(!driver.state.paused && showsOnly(session, MARBLE_HINTS.help, "keys"), "Esc resumes with key hints on the HUD again");
}

function checkResultsHints(session: MarbleSession): void {
    log("--- the results footer follows the last device");
    const {driver} = session;
    expect(playFirstRoll(driver) && driver.won, "the first level is won with keys");
    driver.release();
    driver.awaitResults();
    expect(showsOnly(session, MARBLE_HINTS.results, "keys"), `the results footer names keys ("${MARBLE_HINTS.results.keys}")`);
    expect(!session.screen().includes(MARBLE_HINTS.help.keys), "the HUD help line hides on the results");
    driver.tapPad(UNUSED_PAD_BUTTON);
    expect(showsOnly(session, MARBLE_HINTS.results, "pad"), `a pad button switches the results footer to the pad ("${MARBLE_HINTS.results.pad}")`);
    driver.tapPad(UNUSED_PAD_BUTTON, TOUCH_CONTROLS_PAD);
    expect(showsOnly(session, MARBLE_HINTS.results, "touch") && driver.won, `a touch control press switches it to touch ("${MARBLE_HINTS.results.touch}") and keeps the results open`);
    driver.press(Key.Down);
    expect(showsOnly(session, MARBLE_HINTS.results, "keys"), "a key press switches the results footer back to keys");
    touchEmptySpot(driver);
    expect(driver.won && showsOnly(session, MARBLE_HINTS.results, "touch"), "a tap outside the buttons keeps the results open");
}

async function bannerOnLevel(store: MemorySaveDataStore, levelIndex: number, introOverride?: {readonly introOrNone: string | undefined}): Promise<string> {
    const session = await startCellsMarble(store), {driver, world} = session;
    expect(await driver.titleLoaded(), "the title loads");
    if (introOverride !== undefined) driver.config.levels[levelIndex].intro = introOverride.introOrNone;
    loadMarbleLevel(world, levelIndex);
    expect(await driver.levelLoaded(), `${driver.config.levels[levelIndex].name} starts`);
    driver.step();
    const banner = driver.bannerShown();
    expect(session.screen().includes(banner), "the banner is on the screen in full");
    world.stop();
    return banner;
}

async function checkIntros(config: MarbleConfig): Promise<void> {
    log("--- a level opens with its own line once a level has been cleared");
    const howToPlay = config.hints.start.keys, {id} = config.levels[FIRST_LEVEL], {intro} = config.levels[SECOND_LEVEL];
    const intros = config.levels.slice(SECOND_LEVEL).map(level => level.intro ?? NO_BANNER);
    expect(intros.every(line => line !== NO_BANNER && line.length <= INTRO_MOST_COLUMNS) && new Set(intros).size === intros.length, `every level after the first has its own line of at most ${INTRO_MOST_COLUMNS} columns`);
    const cleared = () => progressStore([record(id, CLEARED_LEVEL_MS, NO_FALLS)], []);
    expect(await bannerOnLevel(progressStore([], []), SECOND_LEVEL) === howToPlay, "with nothing cleared the second level still says how to play");
    expect(await bannerOnLevel(cleared(), SECOND_LEVEL) === intro, `with the first level cleared it shows its line ("${intro}")`);
    expect(await bannerOnLevel(cleared(), FIRST_LEVEL) === howToPlay, "the first level always says how to play");
    expect(await bannerOnLevel(cleared(), SECOND_LEVEL, {introOrNone: undefined}) === NO_BANNER, "a level without a line shows no banner");
}

async function main(): Promise<void> {
    const session = await startCellsMarble(progressStore([], []));
    await checkTitleHints(session);
    await checkPlayHints(session);
    checkResultsHints(session);
    await checkIntros(session.driver.config);
    session.world.stop();
    finishMarbleTest("marble hints");
}

void main();
