import {GamepadAxis, GamepadButton, Key} from "../../../src/engine/input";
import {formatHudText} from "../../../src/engine/ui";
import {MemorySaveDataStore} from "../../../src/engine/saveData";
import {MarbleMedal, MarblePhase} from "../../../demo/marble/generated/config";
import type {MarbleConfig} from "../../../demo/marble/generated/config";
import {LEVEL_NUMBER_OFFSET, secondsText} from "../../../demo/marble/scripts/levels";
import {MarbleMenuAction} from "../../../demo/marble/scripts/menuComponents";
import {playFirstRoll} from "../../support/marble/levelRoutes";
import {fitsScreen, panelArea, panelPixelShare} from "../../support/marble/panels";
import {expect, finishMarbleTest, log} from "../../support/marble/report";
import {CELLS_SIZE, PIXEL_SCREEN, progressStore, record, startCellsMarble, startPixelsMarble} from "../../support/marble/session";
import type {MarbleSession, PixelSession} from "../../support/marble/session";

const FIRST_LEVEL = 0;
const LANES_LEVEL = 1;
const LABYRINTH_LEVEL = 2;
const FERRIES_LEVEL = 3;
const SUMMIT_LEVEL = 4;
const FIRST_ROLL_BEST_MS = 14000;
const LANES_BEST_MS = 30000;
const LANES_FEWEST_FALLS = 2;
const FIRST_ROLL_GEMS = 3;
const LANES_GEMS = 1;
const SEEDED_CLEARS = 2;
const NO_GEMS = 0;
const NO_FALLS = 0;
const NO_QUITS = 0;
const ONE_QUIT = 1;
const LOCKED_CLICK_FRAMES = 10;
const STICK_DOWN = 0.9;
const STICK_AT_REST = 0;
const SETTLE_FRAMES = 30;
const MOSTLY_PANEL = 0.5;
const LINE_BREAK = "\n";
const TITLE_TEXT = "M A R B L E   M A Z E";
const PANEL_TOP_LEFT = "╔";
const PANEL_BOTTOM_RIGHT = "╝";
const TITLE_PANEL = "titlePanel";
const RESULTS_PANEL = "resultsPanel";
const PAUSE_PANEL = "pausePanel";
const NOTHING_FOCUSED = "nothing";
const SETTINGS_ENTRY = MarbleMenuAction.OpenSettings;
const TITLE_BUTTONS: readonly MarbleMenuAction[] = [MarbleMenuAction.StartMarathon, MarbleMenuAction.OpenRecords, MarbleMenuAction.OpenStats, SETTINGS_ENTRY];
const FIRST_TITLE_BUTTON = TITLE_BUTTONS[0];

function seededStore(): MemorySaveDataStore {
    return progressStore([
        record("first-roll", FIRST_ROLL_BEST_MS, NO_FALLS, MarbleMedal.Silver, FIRST_ROLL_GEMS),
        record("lanes", LANES_BEST_MS, LANES_FEWEST_FALLS, MarbleMedal.Bronze, LANES_GEMS),
    ], ["lanes", "labyrinth"]);
}

function rowOf(text: string, levelName: string): string {
    return text.split(LINE_BREAK).find(line => line.includes(levelName)) ?? "";
}

function focusedEntry(session: MarbleSession): string {
    const button = session.driver.focusedButton();
    if (button === undefined) return NOTHING_FOCUSED;
    return button.action === MarbleMenuAction.StartLevel ? levelEntry(button.levelIndex) : button.action;
}

function levelEntry(levelIndex: number): string {
    return `level ${levelIndex + LEVEL_NUMBER_OFFSET}`;
}

function focusedLevel(session: MarbleSession): number | undefined {
    const button = session.driver.focusedButton();
    return button?.action === MarbleMenuAction.StartLevel ? button.levelIndex : undefined;
}

function medalTargetsOf(config: MarbleConfig, levelIndex: number): string {
    const times = config.levels[levelIndex].medalTimes;
    return `Gold ${secondsText(times.goldMs)} s   Silver ${secondsText(times.silverMs)} s   Bronze ${secondsText(times.bronzeMs)} s`;
}

async function checkTitleScreen(): Promise<void> {
    log("--- the title lists the levels with saved progress at 80x24");
    const session = await startCellsMarble(seededStore());
    const {driver} = session, config = driver.config;
    expect(await driver.titleLoaded(), "the game opens on the title scene");
    session.driver.step(SETTLE_FRAMES);
    const text = session.screen(), lines = text.split(LINE_BREAK);
    expect(lines.length === CELLS_SIZE.rows && text.includes(TITLE_TEXT), "the title shows the game name");
    expect(text.includes(PANEL_TOP_LEFT) && text.includes(PANEL_BOTTOM_RIGHT) && text.includes("Esc: quit"), "the whole title panel and its hint fit in 80x24");
    expect(fitsScreen(panelArea(session.world, TITLE_PANEL), CELLS_SIZE.columns, CELLS_SIZE.rows), "the title panel's layout lies inside the screen");
    const firstRow = rowOf(text, config.levels[FIRST_LEVEL].name), lanesRow = rowOf(text, config.levels[LANES_LEVEL].name);
    expect(firstRow.includes(`${secondsText(FIRST_ROLL_BEST_MS)} s`) && firstRow.includes(config.medalNames.silver), `the first level's row shows its best time and medal ("${firstRow.trim()}")`);
    expect(lanesRow.includes(`${secondsText(LANES_BEST_MS)} s`) && lanesRow.includes(`${LANES_FEWEST_FALLS}`) && lanesRow.includes(config.medalNames.bronze), `the lanes row shows best time, fewest falls and medal ("${lanesRow.trim()}")`);
    const gemTotal = config.levels.reduce((total, level) => total + level.gemCount, NO_GEMS);
    expect(firstRow.includes(`${FIRST_ROLL_GEMS}/${config.levels[FIRST_LEVEL].gemCount}`) && lanesRow.includes(`${LANES_GEMS}/${config.levels[LANES_LEVEL].gemCount}`), "the rows show the most gems found on each level");
    expect(text.includes(`Gems ${FIRST_ROLL_GEMS + LANES_GEMS}/${gemTotal}`), `the title totals the gems over every level (${gemTotal})`);
    expect(config.levels.every(level => lines.some(line => line.includes(level.name))), `all ${config.levels.length} level rows fit in 80x24`);
    expect(rowOf(text, config.levels[LABYRINTH_LEVEL].name).includes(config.title.noRecordText), "an unlocked level without a record shows no record yet");
    for (const levelIndex of [FERRIES_LEVEL, SUMMIT_LEVEL]) {
        const name = config.levels[levelIndex].name;
        expect(rowOf(text, name).includes(config.title.lockedText) && driver.isDisabled(driver.button(MarbleMenuAction.StartLevel, levelIndex)), `${name} is shown locked and its button is disabled`);
    }
    expect(focusedLevel(session) === LABYRINTH_LEVEL, `the title focuses the highest unlocked level (${focusedLevel(session)})`);
    expect(text.includes(medalTargetsOf(config, LABYRINTH_LEVEL)), "the detail line shows the focused level's medal times");
    session.world.stop();
}

async function checkKeyNavigation(): Promise<void> {
    log("--- keys move over the unlocked levels and skip locked ones");
    const session = await startCellsMarble(seededStore());
    const {driver} = session, config = driver.config;
    await driver.titleLoaded();
    const steps: readonly [Key, string][] = [
        ...TITLE_BUTTONS.map((action): [Key, string] => [Key.Down, action]),
        [Key.Down, levelEntry(FIRST_LEVEL)], [Key.Down, levelEntry(LANES_LEVEL)], [Key.S, levelEntry(LABYRINTH_LEVEL)],
        [Key.Up, levelEntry(LANES_LEVEL)], [Key.W, levelEntry(FIRST_LEVEL)],
        ...[...TITLE_BUTTONS].reverse().map((action): [Key, string] => [Key.Up, action]),
        [Key.Up, levelEntry(LABYRINTH_LEVEL)],
    ];
    for (const [key, expected] of steps) {
        driver.press(key);
        expect(focusedEntry(session) === expected, `${key} focuses ${expected} (${focusedEntry(session)})`);
    }
    const detailTexts: readonly [MarbleMenuAction, string][] = [
        [MarbleMenuAction.StartMarathon, formatHudText(config.marathon.texts.lockedDetailText, {cleared: SEEDED_CLEARS, count: config.levels.length})],
        [MarbleMenuAction.OpenRecords, config.title.recordsDetailText],
        [MarbleMenuAction.OpenStats, config.title.statsDetailText],
        [SETTINGS_ENTRY, config.title.settingsDetailText],
    ];
    for (const [action, detail] of detailTexts) {
        while (driver.focusedButton()?.action !== action) driver.press(Key.Down);
        expect(session.screen().includes(detail), `the detail line describes ${action} when it is focused`);
    }
    driver.press(Key.Down);
    driver.press(Key.Down);
    expect(session.screen().includes(medalTargetsOf(config, LANES_LEVEL)), "the detail line follows the focus in the same frame");
    expect(driver.click(driver.button(MarbleMenuAction.StartLevel, FERRIES_LEVEL)), "the locked ferries row can be clicked");
    driver.step(LOCKED_CLICK_FRAMES);
    expect(driver.onTitle && focusedLevel(session) !== FERRIES_LEVEL, `clicking a locked level does not start or focus it (${driver.state.phase})`);
    driver.press(Key.Enter);
    expect(driver.state.phase === MarblePhase.Loading && driver.state.levelIndex === LANES_LEVEL, "Enter starts the focused level");
    expect(await driver.levelLoaded() && driver.state.levelIndex === LANES_LEVEL, "the lanes level is playing");
    session.world.stop();
}

async function checkPadNavigation(): Promise<void> {
    log("--- a gamepad moves over the levels and starts one");
    const session = await startCellsMarble(seededStore());
    const {driver} = session;
    await driver.titleLoaded();
    driver.connectPad();
    driver.tapPad(GamepadButton.DPadUp);
    expect(focusedLevel(session) === LANES_LEVEL, `D-pad up moves the focus up (${focusedLevel(session)})`);
    driver.tapPad(GamepadButton.DPadDown);
    expect(focusedLevel(session) === LABYRINTH_LEVEL, `D-pad down moves it back (${focusedLevel(session)})`);
    driver.tiltStick(GamepadAxis.LeftY, STICK_DOWN);
    driver.tiltStick(GamepadAxis.LeftY, STICK_AT_REST);
    expect(focusedEntry(session) === FIRST_TITLE_BUTTON, `the left stick down moves past the locked levels to ${FIRST_TITLE_BUTTON} (${focusedEntry(session)})`);
    TITLE_BUTTONS.forEach(() => driver.tapPad(GamepadButton.DPadDown));
    expect(focusedLevel(session) === FIRST_LEVEL, `D-pad down wraps to the first level (${focusedLevel(session)})`);
    driver.tapPad(GamepadButton.South);
    expect(driver.state.phase === MarblePhase.Loading && await driver.levelLoaded() && driver.state.levelIndex === FIRST_LEVEL, "A starts the focused level");
    session.world.stop();
}

async function checkPointerStart(): Promise<void> {
    log("--- a click starts an unlocked level");
    const session = await startCellsMarble(seededStore());
    const {driver} = session;
    await driver.titleLoaded();
    expect(driver.click(driver.button(MarbleMenuAction.StartLevel, LANES_LEVEL)), "the lanes row is on screen");
    expect(await driver.levelLoaded() && driver.state.levelIndex === LANES_LEVEL, "clicking the lanes row starts the lanes");
    session.world.stop();
}

async function checkFreshStartAndQuit(): Promise<void> {
    log("--- a fresh save starts with only the first level, Esc quits from the title");
    const session = await startCellsMarble(new MemorySaveDataStore());
    const {driver} = session, config = driver.config;
    await driver.titleLoaded();
    const unlocked = config.levels.map((level, index) => !driver.isDisabled(driver.button(MarbleMenuAction.StartLevel, index)));
    expect(unlocked[FIRST_LEVEL] && unlocked.slice(FIRST_LEVEL + 1).every(open => !open), `only the first level is unlocked (${unlocked.join(",")})`);
    expect(focusedLevel(session) === FIRST_LEVEL, "the first level is focused");
    driver.press(Key.Escape);
    expect(session.platform.quitCount === ONE_QUIT, `Esc on the title quits (${session.platform.quitCount})`);
}

async function checkPixels(): Promise<void> {
    log("--- the title, results and pause panels draw on pixels");
    const session: PixelSession = await startPixelsMarble(new MemorySaveDataStore());
    const {driver, world} = session;
    const drawn = (name: string): boolean => {
        const area = panelArea(world, name), frame = session.lastFrame();
        return frame !== undefined && fitsScreen(area, PIXEL_SCREEN.columns, PIXEL_SCREEN.rows) && panelPixelShare(frame, area) > MOSTLY_PANEL;
    };
    expect(await driver.titleLoaded() && drawn(TITLE_PANEL), "the title panel fits the window and is drawn");
    expect(await driver.startLevelFromTitle(FIRST_LEVEL) && playFirstRoll(driver), "the first level is played on pixels");
    driver.release();
    driver.awaitResults();
    expect(drawn(RESULTS_PANEL), "the results panel fits the window and is drawn");
    driver.press(Key.Enter);
    expect(await driver.levelLoaded(), "Next level starts the lanes on pixels");
    driver.press(Key.Escape);
    driver.settleMenu();
    expect(drawn(PAUSE_PANEL), "the pause panel fits the window and is drawn");
    expect(session.platform.quitCount === NO_QUITS, "nothing quit on the way");
    world.stop();
}

async function main(): Promise<void> {
    await checkTitleScreen();
    await checkKeyNavigation();
    await checkPadNavigation();
    await checkPointerStart();
    await checkFreshStartAndQuit();
    await checkPixels();
    finishMarbleTest("marble title");
}

void main();
