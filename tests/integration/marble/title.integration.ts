import {EntityQuery, NULL_ENTITY} from "../../../src/engine/core";
import type {Entity} from "../../../src/engine/core";
import {GamepadAxis, GamepadButton, Key} from "../../../src/engine/input";
import {formatHudText, NOT_IN_TREE, UiImage, UiRect, UiText, UiTreeIndex} from "../../../src/engine/ui";
import {MemorySaveDataStore} from "../../../src/engine/saveData";
import {MarbleMedal, MarblePhase} from "../../../demo/marble/generated/resources";
import type {MarbleConfig} from "../../../demo/marble/generated/resources";
import {LEVEL_NUMBER_OFFSET, secondsText} from "../../../demo/marble/scripts/levels";
import {levelInSetSlot, NO_LEVEL} from "../../../demo/marble/scripts/levelSets";
import {MarbleMenuAction, MarbleMenuButton, TitlePage} from "../../../demo/marble/scripts/menuComponents";
import {playFirstRoll} from "../../support/marble/levelRoutes";
import {MARBLE_HINTS} from "../../support/marble/controlHints";
import {glassColorLimit, panelPixelShare} from "../../support/marble/panels";
import {fitsScreen, panelArea} from "../../support/uiPanels";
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
const MOSTLY_PANEL = 0.4;
const LINE_BREAK = "\n";
const TITLE_TEXT = "M A R B L E   M A Z E";
const PANEL_TOP_LEFT = "╔";
const PANEL_BOTTOM_RIGHT = "╝";
const TITLE_PANEL = "titlePanel";
const RESULTS_PANEL = "resultsPanel";
const PAUSE_PANEL = "pausePanel";
const NOTHING_FOCUSED = "nothing";
const SETTINGS_ENTRY = MarbleMenuAction.OpenSettings;
const BACK_ENTRY = MarbleMenuAction.CloseLevels;
const FRONT_BUTTONS: readonly MarbleMenuAction[] = [MarbleMenuAction.Play, MarbleMenuAction.OpenLevels, MarbleMenuAction.OpenMarathons, MarbleMenuAction.OpenRecords, MarbleMenuAction.OpenStats, SETTINGS_ENTRY];
const TAGLINE = "Tilt the board. Roll the marble home.";
const TITLE_NAME = "titleName";
const COMPACT_SHARE = 0.5;
const WORDMARK = "titleWordmark";
const FRONT_PAGE = "frontPage";
const LEVELS_PAGE = "levelsPage";
const SAME_SIZE_TOLERANCE = 0.001;
const ONE_TIME = 1;
const WITH_ENTITIES = {includeEntity: true} as const;
const FIRST_WORLD = 0;
const SECOND_WORLD = 1;
const THIRD_WORLD = 2;
const FOURTH_WORLD = 3;
const FIRST_SLOT = 0;
const CLEARED_LEVEL_MS = 30000;
const FIRST_WORLD_LEVEL_IDS: readonly string[] = ["first-roll", "lanes", "labyrinth", "ferries", "summit", "bumper-alley", "slipstream", "grand-tour"];

function levelsOfWorld(config: MarbleConfig, worldIndex: number): number[] {
    const levels: number[] = [];
    for (let slot = FIRST_SLOT; levelInSetSlot(config, worldIndex, slot) !== NO_LEVEL; slot++) levels.push(levelInSetSlot(config, worldIndex, slot));
    return levels;
}

function levelLocked(session: MarbleSession, levelIndex: number): boolean {
    const {driver} = session;
    return driver.isDisabled(driver.button(MarbleMenuAction.StartLevel, levelIndex));
}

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

function frontButtonsTopDown(session: MarbleSession): MarbleMenuAction[] {
    const {world} = session, tree = world.resources.get(UiTreeIndex), rows: {action: MarbleMenuAction; y: number}[] = [];
    new EntityQuery(world, [MarbleMenuButton, UiRect]).stream({read: {button: MarbleMenuButton, rect: UiRect}}, WITH_ENTITIES).consume(row => {
        if (tree.indexOf(row.entity) !== NOT_IN_TREE) rows.push({action: row.button.action, y: row.rect.y});
    });
    return rows.sort((first, second) => first.y - second.y).map(row => row.action);
}

function labelOf(session: MarbleSession, action: MarbleMenuAction): string {
    const button = session.driver.button(action);
    return session.world.entityManager.getComponent<UiText>(button, UiText)?.text ?? "";
}

function namedEntity(session: MarbleSession, name: string): Entity {
    let found: Entity = NULL_ENTITY;
    new EntityQuery(session.world, [UiRect]).stream({read: {rect: UiRect}}, WITH_ENTITIES).consume(row => {
        if (session.world.entityManager.nameOf(row.entity) === name) found = row.entity;
    });
    return found;
}

function insidePanel(session: MarbleSession, name: string): boolean {
    const inner = panelArea(session.world, name), outer = panelArea(session.world, TITLE_PANEL);
    return inner.x >= outer.x && inner.y >= outer.y && inner.x + inner.width <= outer.x + outer.width && inner.y + inner.height <= outer.y + outer.height;
}

function drawnAtOwnPixels(session: MarbleSession, name: string): boolean {
    const picture = session.world.entityManager.getComponent<UiImage>(namedEntity(session, name), UiImage)?.image, area = panelArea(session.world, name);
    if (picture === undefined || picture === null) return false;
    const timesAcross = area.width * PIXEL_SCREEN.cellWidthPx / picture.sizeX, timesDown = area.height * PIXEL_SCREEN.cellHeightPx / picture.sizeY;
    return Math.abs(timesAcross - timesDown) < SAME_SIZE_TOLERANCE && Math.abs(timesAcross - Math.round(timesAcross)) < SAME_SIZE_TOLERANCE && Math.round(timesAcross) >= ONE_TIME;
}

function playDetailOf(config: MarbleConfig, levelIndex: number): string {
    return formatHudText(config.title.playDetailText, {number: levelIndex + LEVEL_NUMBER_OFFSET, name: config.levels[levelIndex].name});
}

async function checkFrontPage(): Promise<void> {
    log("--- the title opens on a short front page over the board at 80x24");
    const session = await startCellsMarble(seededStore());
    const {driver} = session, config = driver.config;
    expect(await driver.titleLoaded() && driver.titlePage() === TitlePage.Front, "the game opens on the front page");
    driver.step(SETTLE_FRAMES);
    const text = session.screen(), lines = text.split(LINE_BREAK);
    expect(lines.length === CELLS_SIZE.rows && text.includes(TITLE_TEXT) && text.includes(TAGLINE), "the front page shows the game name and its tagline");
    expect(text.includes(PANEL_TOP_LEFT) && text.includes(PANEL_BOTTOM_RIGHT) && text.includes(MARBLE_HINTS.title.keys), "the whole front page and its hint fit in 80x24");
    const area = panelArea(session.world, TITLE_PANEL);
    expect(fitsScreen(area, CELLS_SIZE.columns, CELLS_SIZE.rows) && area.width * area.height < CELLS_SIZE.columns * CELLS_SIZE.rows * COMPACT_SHARE, `the front panel is compact and leaves the board in view (${area.width}x${area.height})`);
    const order = frontButtonsTopDown(session);
    expect(order.join() === FRONT_BUTTONS.join(), `the front page lists ${FRONT_BUTTONS.join(", ")} (${order.join(", ")})`);
    expect(labelOf(session, MarbleMenuAction.Play) === config.title.continueLabel, `with levels cleared the first button reads ${config.title.continueLabel} (${labelOf(session, MarbleMenuAction.Play)})`);
    expect(focusedEntry(session) === MarbleMenuAction.Play, `the front page focuses Play (${focusedEntry(session)})`);
    expect(text.includes(playDetailOf(config, LABYRINTH_LEVEL)), "the line under the buttons names the level Play starts");
    expect(!config.levels.some(level => text.includes(level.name) && level.name !== config.levels[LABYRINTH_LEVEL].name), "the level table stays off the front page");
    driver.press(Key.Enter);
    expect(driver.state.phase === MarblePhase.Loading && await driver.levelLoaded() && driver.state.levelIndex === LABYRINTH_LEVEL, "Enter on Continue plays the highest unlocked level");
    session.world.stop();
}

async function checkFrontKeys(): Promise<void> {
    log("--- keys move over the front page buttons, each with its own line");
    const session = await startCellsMarble(seededStore());
    const {driver} = session, config = driver.config;
    await driver.titleLoaded();
    const steps: readonly [Key, string][] = [
        ...FRONT_BUTTONS.filter(action => action !== MarbleMenuAction.Play).map((action): [Key, string] => [Key.Down, action]),
        [Key.Down, MarbleMenuAction.Play], [Key.Up, SETTINGS_ENTRY], [Key.W, MarbleMenuAction.OpenStats], [Key.S, SETTINGS_ENTRY],
    ];
    for (const [key, expected] of steps) {
        driver.press(key);
        expect(focusedEntry(session) === expected, `${key} focuses ${expected} (${focusedEntry(session)})`);
    }
    const gemTotal = config.levels.reduce((total, level) => total + level.gemCount, NO_GEMS);
    const detailTexts: readonly [MarbleMenuAction, string][] = [
        [MarbleMenuAction.OpenLevels, formatHudText(config.title.levelsDetailText, {cleared: SEEDED_CLEARS, count: config.levels.length, gems: FIRST_ROLL_GEMS + LANES_GEMS, total: gemTotal})],
        [MarbleMenuAction.OpenMarathons, formatHudText(config.marathon.texts.lockedDetailText, {goal: config.levelSets[FIRST_WORLD].name, cleared: SEEDED_CLEARS, count: config.levelSets[FIRST_WORLD].levelCount})],
        [MarbleMenuAction.OpenRecords, config.title.recordsDetailText],
        [MarbleMenuAction.OpenStats, config.title.statsDetailText],
        [SETTINGS_ENTRY, config.title.settingsDetailText],
        [MarbleMenuAction.Play, playDetailOf(config, LABYRINTH_LEVEL)],
    ];
    for (const [action, detail] of detailTexts) {
        while (driver.focusedButton()?.action !== action) driver.press(Key.Down);
        expect(session.screen().includes(detail), `the line under the buttons describes ${action} when it is focused ("${detail}")`);
    }
    while (driver.focusedButton()?.action !== MarbleMenuAction.OpenMarathons) driver.press(Key.Down);
    driver.press(Key.Enter);
    expect(driver.onTitle && driver.titlePage() === TitlePage.Front && focusedEntry(session) === MarbleMenuAction.OpenMarathons, "Enter on the locked Marathon stays on the front page");
    driver.press(Key.Up);
    driver.press(Key.Enter);
    expect(driver.titlePage() === TitlePage.Levels && focusedLevel(session) === LABYRINTH_LEVEL, `Enter on Levels opens the Levels page on the highest unlocked level (${focusedLevel(session)})`);
    session.world.stop();
}

async function checkLevelsPage(): Promise<void> {
    log("--- the Levels page lists the levels with saved progress at 80x24");
    const session = await startCellsMarble(seededStore());
    const {driver} = session, config = driver.config;
    expect(await driver.titleLoaded() && driver.openLevelsPage(), "Levels opens the Levels page");
    driver.step(SETTLE_FRAMES);
    const text = session.screen(), lines = text.split(LINE_BREAK);
    expect(lines.length === CELLS_SIZE.rows && text.includes(TITLE_TEXT) && !text.includes(config.title.continueLabel), "the Levels page keeps the game name and replaces the front page buttons");
    expect(text.includes(PANEL_TOP_LEFT) && text.includes(PANEL_BOTTOM_RIGHT) && text.includes(MARBLE_HINTS.levels.keys), "the whole Levels page and its hint fit in 80x24");
    expect(fitsScreen(panelArea(session.world, TITLE_PANEL), CELLS_SIZE.columns, CELLS_SIZE.rows), "the Levels page's layout lies inside the screen");
    const firstRow = rowOf(text, config.levels[FIRST_LEVEL].name), lanesRow = rowOf(text, config.levels[LANES_LEVEL].name);
    expect(firstRow.includes(`${secondsText(FIRST_ROLL_BEST_MS)} s`) && firstRow.includes(config.medalNames.silver), `the first level's row shows its best time and medal ("${firstRow.trim()}")`);
    expect(lanesRow.includes(`${secondsText(LANES_BEST_MS)} s`) && lanesRow.includes(`${LANES_FEWEST_FALLS}`) && lanesRow.includes(config.medalNames.bronze), `the lanes row shows best time, fewest falls and medal ("${lanesRow.trim()}")`);
    const gemTotal = config.levels.reduce((total, level) => total + level.gemCount, NO_GEMS);
    expect(firstRow.includes(`${FIRST_ROLL_GEMS}/${config.levels[FIRST_LEVEL].gemCount}`) && lanesRow.includes(`${LANES_GEMS}/${config.levels[LANES_LEVEL].gemCount}`), "the rows show the most gems found on each level");
    expect(text.includes(`Gems ${FIRST_ROLL_GEMS + LANES_GEMS}/${gemTotal}`), `the Levels page totals the gems over every level (${gemTotal})`);
    const firstWorld = levelsOfWorld(config, FIRST_WORLD);
    expect(firstWorld.every(index => lines.some(line => line.includes(config.levels[index].name))) && text.includes(formatHudText(config.title.setHeadingText, {name: config.levelSets[FIRST_WORLD].name})), `the ${firstWorld.length} rows of ${config.levelSets[FIRST_WORLD].name} fit in 80x24 under its heading`);
    expect(rowOf(text, config.levels[LABYRINTH_LEVEL].name).includes(config.title.noRecordText), "an unlocked level without a record shows no record yet");
    for (const levelIndex of [FERRIES_LEVEL, SUMMIT_LEVEL]) {
        const name = config.levels[levelIndex].name;
        expect(rowOf(text, name).includes(config.title.lockedText) && driver.isDisabled(driver.button(MarbleMenuAction.StartLevel, levelIndex)), `${name} is shown locked and its button is disabled`);
    }
    expect(focusedLevel(session) === LABYRINTH_LEVEL, `the Levels page focuses the highest unlocked level (${focusedLevel(session)})`);
    expect(text.includes(medalTargetsOf(config, LABYRINTH_LEVEL)), "the detail line shows the focused level's medal times");
    session.world.stop();
}

async function checkLevelsKeys(): Promise<void> {
    log("--- keys move over the unlocked levels and Back, and Esc goes back to the front page");
    const session = await startCellsMarble(seededStore());
    const {driver} = session, config = driver.config;
    await driver.titleLoaded();
    driver.openLevelsPage();
    const steps: readonly [Key, string][] = [
        [Key.Down, BACK_ENTRY], [Key.Down, levelEntry(FIRST_LEVEL)], [Key.Down, levelEntry(LANES_LEVEL)], [Key.S, levelEntry(LABYRINTH_LEVEL)],
        [Key.Up, levelEntry(LANES_LEVEL)], [Key.W, levelEntry(FIRST_LEVEL)], [Key.Up, BACK_ENTRY], [Key.Up, levelEntry(LABYRINTH_LEVEL)],
    ];
    for (const [key, expected] of steps) {
        driver.press(key);
        expect(focusedEntry(session) === expected, `${key} focuses ${expected} (${focusedEntry(session)})`);
    }
    driver.press(Key.Down);
    expect(session.screen().includes(config.title.backDetailText), "the detail line describes Back when it is focused");
    driver.press(Key.Down);
    driver.press(Key.Down);
    expect(session.screen().includes(medalTargetsOf(config, LANES_LEVEL)), "the detail line follows the focus in the same frame");
    expect(driver.click(driver.button(MarbleMenuAction.StartLevel, FERRIES_LEVEL)), "the locked ferries row can be clicked");
    driver.step(LOCKED_CLICK_FRAMES);
    expect(driver.onTitle && focusedLevel(session) !== FERRIES_LEVEL, `clicking a locked level does not start or focus it (${driver.state.phase})`);
    driver.press(Key.Escape);
    expect(driver.titlePage() === TitlePage.Front && focusedEntry(session) === MarbleMenuAction.OpenLevels && session.platform.quitCount === NO_QUITS, `Esc on the Levels page goes back to the front page with Levels focused (${focusedEntry(session)})`);
    expect(session.screen().includes(MARBLE_HINTS.title.keys), "the front page hint is back");
    driver.press(Key.Up);
    expect(session.screen().includes(playDetailOf(config, LANES_LEVEL)), "Continue now names the level focused last on the Levels page");
    driver.press(Key.Down);
    driver.press(Key.Enter);
    expect(driver.titlePage() === TitlePage.Levels && focusedLevel(session) === LANES_LEVEL, `the Levels page opens again on the level focused last (${focusedEntry(session)})`);
    driver.press(Key.Enter);
    expect(driver.state.phase === MarblePhase.Loading && driver.state.levelIndex === LANES_LEVEL, "Enter starts the focused level");
    expect(await driver.levelLoaded() && driver.state.levelIndex === LANES_LEVEL, "the lanes level is playing");
    session.world.stop();
}

async function checkPadNavigation(): Promise<void> {
    log("--- a gamepad reaches both pages, backs out with B and starts a level");
    const session = await startCellsMarble(seededStore());
    const {driver} = session;
    await driver.titleLoaded();
    driver.connectPad();
    driver.tapPad(GamepadButton.DPadDown);
    expect(focusedEntry(session) === MarbleMenuAction.OpenLevels, `D-pad down moves from Play to Levels (${focusedEntry(session)})`);
    driver.tapPad(GamepadButton.South);
    driver.step();
    expect(driver.titlePage() === TitlePage.Levels && focusedLevel(session) === LABYRINTH_LEVEL, `A opens the Levels page (${focusedLevel(session)})`);
    driver.tapPad(GamepadButton.DPadUp);
    expect(focusedLevel(session) === LANES_LEVEL, `D-pad up moves the focus up (${focusedLevel(session)})`);
    driver.tapPad(GamepadButton.DPadDown);
    expect(focusedLevel(session) === LABYRINTH_LEVEL, `D-pad down moves it back (${focusedLevel(session)})`);
    driver.tiltStick(GamepadAxis.LeftY, STICK_DOWN);
    driver.tiltStick(GamepadAxis.LeftY, STICK_AT_REST);
    expect(focusedEntry(session) === BACK_ENTRY, `the left stick down moves past the locked levels to Back (${focusedEntry(session)})`);
    driver.tapPad(GamepadButton.DPadDown);
    expect(focusedLevel(session) === FIRST_LEVEL, `D-pad down wraps to the first level (${focusedLevel(session)})`);
    driver.tapPad(GamepadButton.East);
    driver.step();
    expect(driver.titlePage() === TitlePage.Front && focusedEntry(session) === MarbleMenuAction.OpenLevels && session.platform.quitCount === NO_QUITS, `B goes back to the front page with Levels focused (${focusedEntry(session)})`);
    driver.tapPad(GamepadButton.East);
    driver.step();
    expect(driver.onTitle && session.platform.quitCount === NO_QUITS, "B on the front page does not quit");
    driver.tapPad(GamepadButton.South);
    driver.step();
    expect(driver.titlePage() === TitlePage.Levels && focusedLevel(session) === FIRST_LEVEL, `A opens the Levels page again on the level focused last (${focusedEntry(session)})`);
    driver.tapPad(GamepadButton.South);
    expect(driver.state.phase === MarblePhase.Loading && await driver.levelLoaded() && driver.state.levelIndex === FIRST_LEVEL, "A starts the focused level");
    session.world.stop();
}

async function checkPointer(): Promise<void> {
    log("--- clicks open the Levels page, go back and start a level");
    const session = await startCellsMarble(seededStore());
    const {driver} = session;
    await driver.titleLoaded();
    expect(driver.click(driver.button(MarbleMenuAction.OpenLevels)) && driver.titlePage() === TitlePage.Levels, "clicking Levels opens the Levels page");
    expect(driver.click(driver.button(MarbleMenuAction.CloseLevels)) && driver.titlePage() === TitlePage.Front && focusedEntry(session) === MarbleMenuAction.OpenLevels, `clicking Back returns to the front page with Levels focused (${focusedEntry(session)})`);
    expect(driver.click(driver.button(MarbleMenuAction.OpenLevels)) && driver.click(driver.button(MarbleMenuAction.StartLevel, LANES_LEVEL)), "the lanes row is on screen");
    expect(await driver.levelLoaded() && driver.state.levelIndex === LANES_LEVEL, "clicking the lanes row starts the lanes");
    session.world.stop();
}

async function checkFreshStartAndQuit(): Promise<void> {
    log("--- a fresh save starts with only the first level, Esc quits from the front page");
    const session = await startCellsMarble(new MemorySaveDataStore());
    const {driver} = session, config = driver.config;
    await driver.titleLoaded();
    expect(labelOf(session, MarbleMenuAction.Play) === config.title.playLabel && session.screen().includes(playDetailOf(config, FIRST_LEVEL)), `a fresh save shows ${config.title.playLabel} for the first level`);
    expect(driver.openLevelsPage(), "the Levels page opens");
    const firstWorldOpen = levelsOfWorld(config, FIRST_WORLD).map(index => !levelLocked(session, index));
    expect(firstWorldOpen[FIRST_LEVEL] && firstWorldOpen.slice(FIRST_LEVEL + 1).every(open => !open), `only the first level of the first world is unlocked (${firstWorldOpen.join(",")})`);
    expect(focusedLevel(session) === FIRST_LEVEL, "the first level is focused");
    driver.press(Key.Right);
    const secondWorld = levelsOfWorld(config, SECOND_WORLD), lastOfFirstWorld = config.levels[secondWorld[FIRST_SLOT] - LEVEL_NUMBER_OFFSET].name;
    expect(secondWorld.every(index => levelLocked(session, index)), "every level of the second world is locked");
    expect(focusedLevel(session) === undefined && session.screen().includes(formatHudText(config.title.setLockedText, {level: lastOfFirstWorld, set: config.levelSets[SECOND_WORLD].name})), "a locked world focuses no level and names the level that opens it");
    driver.press(Key.Left);
    expect(focusedLevel(session) === FIRST_LEVEL, "Left back on the first world focuses the first level again");
    driver.press(Key.Escape);
    expect(driver.titlePage() === TitlePage.Front && session.platform.quitCount === NO_QUITS, "the first Esc only leaves the Levels page");
    driver.press(Key.Escape);
    expect(session.platform.quitCount === ONE_QUIT, `Esc on the front page quits (${session.platform.quitCount})`);
}

function firstWorldClearedStore(): MemorySaveDataStore {
    const levels = FIRST_WORLD_LEVEL_IDS.map(id => record(id, CLEARED_LEVEL_MS, NO_FALLS));
    return progressStore(levels, FIRST_WORLD_LEVEL_IDS.slice(FIRST_LEVEL + LEVEL_NUMBER_OFFSET));
}

function worldShown(session: MarbleSession, worldIndex: number): boolean {
    const config = session.driver.config;
    return session.screen().includes(formatHudText(config.title.setHeadingText, {name: config.levelSets[worldIndex].name}));
}

async function checkWorldPages(): Promise<void> {
    log("--- the Levels page pages between the worlds with keys, the pad and a tap on the heading");
    const session = await startCellsMarble(firstWorldClearedStore());
    const {driver} = session, config = driver.config;
    expect(await driver.titleLoaded(), "the title opens");
    const [firstOfSecondWorld] = levelsOfWorld(config, SECOND_WORLD);
    expect(session.screen().includes(playDetailOf(config, firstOfSecondWorld)), "Continue names the first level of the second world");
    expect(driver.openLevelsPage(), "the Levels page opens");
    const [firstOfSecondWorldAgain] = levelsOfWorld(config, SECOND_WORLD), firstWorld = levelsOfWorld(config, FIRST_WORLD), lastOfFirstWorld = firstWorld[firstWorld.length - LEVEL_NUMBER_OFFSET];
    expect(firstOfSecondWorldAgain === firstOfSecondWorld && worldShown(session, SECOND_WORLD) && focusedLevel(session) === firstOfSecondWorld, `a save from before the second world opens on it with its first level unlocked and focused (${focusedLevel(session)})`);
    const seen = new Set<string>();
    const noteRows = () => config.levels.forEach(level => {
        if (session.screen().includes(level.name)) seen.add(level.name);
    });
    noteRows();
    driver.press(Key.Right);
    const thirdWorld = levelsOfWorld(config, THIRD_WORLD), lastOfSecondWorld = config.levels[thirdWorld[FIRST_SLOT] - LEVEL_NUMBER_OFFSET].name;
    expect(worldShown(session, THIRD_WORLD) && thirdWorld.every(index => levelLocked(session, index)), "Right shows the third world with every level locked");
    expect(session.screen().includes(formatHudText(config.title.setLockedText, {level: lastOfSecondWorld, set: config.levelSets[THIRD_WORLD].name})), `the third world names ${lastOfSecondWorld} as the level that opens it`);
    noteRows();
    driver.press(Key.Right);
    expect(worldShown(session, FOURTH_WORLD) && levelsOfWorld(config, FOURTH_WORLD).every(index => levelLocked(session, index)), "Right again shows the fourth world, locked too");
    noteRows();
    driver.press(Key.Left);
    expect(worldShown(session, THIRD_WORLD), "Left goes back to the third world");
    driver.press(Key.Left);
    expect(worldShown(session, SECOND_WORLD) && focusedLevel(session) === firstOfSecondWorld, "Left goes back to the second world");
    driver.press(Key.Left);
    expect(worldShown(session, FIRST_WORLD) && focusedLevel(session) === lastOfFirstWorld, `Left shows the first world and focuses its highest unlocked level (${focusedLevel(session)})`);
    noteRows();
    expect(seen.size === config.levels.length, `paging at 80x24 shows every one of the ${config.levels.length} level rows (${seen.size}: ${[...seen].join(",")})`);
    driver.press(Key.Right);
    expect(worldShown(session, SECOND_WORLD) && focusedLevel(session) === firstOfSecondWorld, "Right goes back to the second world and its unlocked level");
    driver.connectPad();
    driver.tapPad(GamepadButton.DPadLeft);
    expect(worldShown(session, FIRST_WORLD), "D-pad left pages to the first world");
    driver.tapPad(GamepadButton.DPadRight);
    expect(worldShown(session, SECOND_WORLD), "D-pad right pages to the second world");
    for (const world of [THIRD_WORLD, FOURTH_WORLD, FIRST_WORLD, SECOND_WORLD]) {
        expect(driver.click(driver.levelSetHeading()) && worldShown(session, world), `a tap on the world heading pages on to ${config.levelSets[world].name}`);
    }
    driver.press(Key.Down);
    expect(focusedEntry(session) === BACK_ENTRY, `Down skips the locked levels of the second world (${focusedEntry(session)})`);
    driver.press(Key.Up);
    expect(focusedLevel(session) === firstOfSecondWorld, "Up returns to the unlocked level");
    driver.press(Key.Enter);
    expect(await driver.levelLoaded() && driver.state.levelIndex === firstOfSecondWorld, "Enter starts the first level of the second world");
    session.world.stop();
}

async function checkLevelSelectLanding(): Promise<void> {
    log("--- Level select from a level comes back to the Levels page on that level");
    const session = await startCellsMarble(seededStore());
    const {driver} = session;
    expect(await driver.startLevelFromTitle(LANES_LEVEL), "the lanes start from the Levels page");
    driver.press(Key.Escape);
    driver.settleMenu();
    while (driver.focusedButton()?.action !== MarbleMenuAction.LevelSelect) driver.press(Key.Down);
    driver.press(Key.Enter);
    expect(await driver.titleLoaded() && driver.titlePage() === TitlePage.Levels && focusedLevel(session) === LANES_LEVEL, `Level select lands on the Levels page with the lanes focused (${focusedEntry(session)})`);
    driver.press(Key.Escape);
    expect(driver.titlePage() === TitlePage.Front && focusedEntry(session) === MarbleMenuAction.OpenLevels && session.platform.quitCount === NO_QUITS, "Esc goes on to the front page");
    session.world.stop();
}

async function checkPixels(): Promise<void> {
    log("--- the title, results and pause panels draw on pixels");
    const session: PixelSession = await startPixelsMarble(new MemorySaveDataStore());
    const {driver, world} = session;
    const drawn = (name: string): boolean => {
        const area = panelArea(world, name), frame = session.lastFrame();
        return frame !== undefined && fitsScreen(area, PIXEL_SCREEN.columns, PIXEL_SCREEN.rows) && panelPixelShare(frame, area, glassColorLimit(world, name)) > MOSTLY_PANEL;
    };
    expect(await driver.titleLoaded() && drawn(FRONT_PAGE), "the see-through title panel fits the window and is drawn");
    expect(namedEntity(session, TITLE_NAME) === NULL_ENTITY && drawnAtOwnPixels(session, WORDMARK), "the game name is a picture drawn at its own pixels in place of the lettered name");
    expect(insidePanel(session, WORDMARK), "the big game name lies inside the panel");
    expect(driver.openLevelsPage(), "the Levels page opens on pixels");
    driver.settleMenu();
    expect(drawn(LEVELS_PAGE), "the Levels page fits the window and is drawn");
    expect(driver.openFrontPage(), "Esc goes back to the front page on pixels");
    expect(await driver.startLevelFromTitle(FIRST_LEVEL) && playFirstRoll(driver), "the first level is played on pixels");
    driver.release();
    driver.awaitResults();
    expect(drawn(RESULTS_PANEL), "the see-through results panel fits the window and is drawn");
    driver.press(Key.Enter);
    expect(await driver.levelLoaded(), "Next level starts the lanes on pixels");
    driver.press(Key.Escape);
    driver.settleMenu();
    expect(drawn(PAUSE_PANEL), "the see-through pause panel fits the window and is drawn");
    expect(session.platform.quitCount === NO_QUITS, "nothing quit on the way");
    world.stop();
}

async function main(): Promise<void> {
    await checkFrontPage();
    await checkFrontKeys();
    await checkLevelsPage();
    await checkLevelsKeys();
    await checkPadNavigation();
    await checkPointer();
    await checkFreshStartAndQuit();
    await checkWorldPages();
    await checkLevelSelectLanding();
    await checkPixels();
    finishMarbleTest("marble title");
}

void main();
