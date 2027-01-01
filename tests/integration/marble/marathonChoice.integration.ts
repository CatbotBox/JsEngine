import {GamepadButton, Key, PointerKind} from "../../../src/engine/input";
import {MemorySaveDataStore} from "../../../src/engine/saveData";
import {formatHudText} from "../../../src/engine/ui";
import {MarbleMarathon, MarbleMedal, MarblePhase, TitlePanel} from "../../../demo/marble/generated/resources";
import type {MarbleConfig} from "../../../demo/marble/generated/resources";
import {secondsText} from "../../../demo/marble/scripts/levels";
import {EVERY_SET, marathonFirstLevel, marathonMedalTimes, marathonName} from "../../../demo/marble/scripts/marathonCourses";
import {MarbleMenuAction} from "../../../demo/marble/scripts/menuComponents";
import {fitsScreen, panelArea, panelShown} from "../../support/uiPanels";
import {MARBLE_HINTS} from "../../support/marble/controlHints";
import {expect, finishMarbleTest, log} from "../../support/marble/report";
import {CELLS_SIZE, progressStore, record, startCellsMarble} from "../../support/marble/session";
import type {MarbleSession} from "../../support/marble/session";

const FIRST_WORLD = 0;
const SECOND_WORLD = 1;
const THIRD_WORLD = 2;
const CLEARED_MS = 30000;
const NO_FALLS = 0;
const ONE_LEVEL = 1;
const NO_QUITS = 0;
const HALVES = 2;
const FAR_CORNER = 1;
const CHOICE_PANEL = "marathonChoicePanel";
const TITLE_PANEL = "titlePanel";
const MOVE_FILE = "menuMove.wav";
const CONFIRM_FILE = "menuConfirm.wav";
const BACK_FILE = "menuBack.wav";
const DENIED_FILE = "menuDenied.wav";

async function startWithCleared(clearedLevels: (config: MarbleConfig) => number): Promise<MarbleSession> {
    const probe = await startCellsMarble(new MemorySaveDataStore()), {config} = probe.driver, ids = config.levels.map(level => level.id);
    probe.world.stop();
    const session = await startCellsMarble(progressStore(ids.slice(0, clearedLevels(config)).map(id => record(id, CLEARED_MS, NO_FALLS, MarbleMedal.None)), []));
    expect(await session.driver.titleLoaded(), "the title opens");
    return session;
}

function press(session: MarbleSession, key: Key): void {
    session.driver.press(key);
    session.driver.settleMenu();
}

function choiceOpen(session: MarbleSession): boolean {
    return panelShown(session.world, CHOICE_PANEL) && !panelShown(session.world, TITLE_PANEL) && session.driver.state.titlePanel === TitlePanel.Marathons;
}

function backOnMarathon(session: MarbleSession): boolean {
    return panelShown(session.world, TITLE_PANEL) && !panelShown(session.world, CHOICE_PANEL) && session.driver.focusedButton()?.action === MarbleMenuAction.OpenMarathons && session.platform.quitCount === NO_QUITS;
}

function plays(session: MarbleSession, file: string): number {
    return session.hostCommands.playsOf(file).length;
}

function targetsOf(config: MarbleConfig, setIndex: number): string {
    const times = marathonMedalTimes(config, setIndex);
    return formatHudText(config.title.medalTargetsText, {gold: secondsText(times.goldMs), silver: secondsText(times.silverMs), bronze: secondsText(times.bronzeMs)});
}

async function checkFirstLock(): Promise<void> {
    log("--- the Marathon button stays locked until one world is cleared");
    const session = await startWithCleared(config => config.levelSets[FIRST_WORLD].levelCount - ONE_LEVEL), {driver} = session, {config} = driver;
    driver.focusButton(MarbleMenuAction.OpenMarathons);
    const {name, levelCount} = config.levelSets[FIRST_WORLD], lockedText = formatHudText(config.marathon.texts.lockedDetailText, {goal: name, cleared: levelCount - ONE_LEVEL, count: levelCount});
    expect(session.screen().includes(lockedText), `it says what opens it ("${lockedText}")`);
    const denied = plays(session, DENIED_FILE);
    press(session, Key.Enter);
    expect(backOnMarathon(session) && plays(session, DENIED_FILE) === denied + ONE_LEVEL, "Enter on it is refused with the denied sound");
    session.world.stop();
}

async function checkKeys(): Promise<void> {
    log("--- the choice lists every world and all of them at 80x24, and keys move over the open ones");
    const session = await startWithCleared(config => marathonFirstLevel(config, THIRD_WORLD) + ONE_LEVEL), {driver, world} = session, {config} = driver, texts = config.marathon.texts;
    driver.focusButton(MarbleMenuAction.OpenMarathons);
    expect(session.screen().includes(formatHudText(texts.detailText, {count: config.levels.length})), "the open Marathon button says what it holds");
    const confirms = plays(session, CONFIRM_FILE);
    press(session, Key.Enter);
    const text = session.screen();
    expect(choiceOpen(session) && plays(session, CONFIRM_FILE) === confirms + ONE_LEVEL, "Enter opens the choice in place of the title with the confirm sound");
    expect(fitsScreen(panelArea(world, CHOICE_PANEL), CELLS_SIZE.columns, CELLS_SIZE.rows) && text.includes(MARBLE_HINTS.marathons.keys), "it fits 80x24 with its key hint");
    expect([...config.levelSets.map(set => set.name), texts.everySetName].every(name => text.includes(name)), "it lists every world and all worlds");
    const thirdLock = formatHudText(texts.lockedRowText, {goal: config.levelSets[THIRD_WORLD].name, cleared: ONE_LEVEL, count: config.levelSets[THIRD_WORLD].levelCount});
    expect(text.includes(thirdLock) && driver.isDisabled(driver.marathonRow(THIRD_WORLD)) && driver.isDisabled(driver.marathonRow(EVERY_SET)), `locked rows say what opens them ("${thirdLock}")`);
    expect(driver.focusedEntity() === driver.marathonRow(FIRST_WORLD) && text.includes(targetsOf(config, FIRST_WORLD)), "the first open one is focused with its medal times");
    const moves = plays(session, MOVE_FILE);
    press(session, Key.Down);
    expect(driver.focusedEntity() === driver.marathonRow(SECOND_WORLD) && session.screen().includes(targetsOf(config, SECOND_WORLD)) && plays(session, MOVE_FILE) === moves + ONE_LEVEL, "Down moves to the next with the move sound");
    press(session, Key.Down);
    expect(driver.focusedButton()?.action === MarbleMenuAction.ClosePanel && session.screen().includes(config.title.backDetailText), "Down again skips the locked ones to Back");
    const denied = plays(session, DENIED_FILE);
    driver.click(driver.marathonRow(THIRD_WORLD));
    driver.settleMenu();
    expect(choiceOpen(session) && plays(session, DENIED_FILE) === denied + ONE_LEVEL, "clicking a locked one is refused");
    const backs = plays(session, BACK_FILE);
    press(session, Key.Escape);
    expect(backOnMarathon(session) && plays(session, BACK_FILE) === backs + ONE_LEVEL, "Esc returns to the front page on Marathon with the back sound");
    press(session, Key.Enter);
    driver.click(driver.button(MarbleMenuAction.ClosePanel));
    driver.settleMenu();
    expect(backOnMarathon(session), "clicking Back does too");
    press(session, Key.Enter);
    driver.click(driver.marathonRow(SECOND_WORLD));
    expect(await driver.levelLoaded() && world.resources.get(MarbleMarathon).setIndex === SECOND_WORLD && driver.state.levelIndex === marathonFirstLevel(config, SECOND_WORLD), "a click on an open one starts it");
    world.stop();
}

async function checkPadAndTouch(): Promise<void> {
    log("--- a pad and touch choose a marathon, each with its own hint");
    const session = await startWithCleared(config => config.levels.length), {driver, world} = session;
    driver.connectPad();
    driver.focusButton(MarbleMenuAction.OpenMarathons);
    driver.tapPad(GamepadButton.South);
    driver.settleMenu();
    expect(choiceOpen(session) && session.screen().includes(MARBLE_HINTS.marathons.pad), "A opens the choice with the pad hint");
    driver.tapPad(GamepadButton.East);
    driver.settleMenu();
    expect(backOnMarathon(session), "B goes back to Marathon");
    expect(driver.click(driver.button(MarbleMenuAction.OpenMarathons), PointerKind.Touch), "Marathon takes a tap");
    driver.settleMenu();
    expect(choiceOpen(session) && session.screen().includes(MARBLE_HINTS.marathons.touch), "the tap opens the choice with the touch hint");
    driver.touchAt(FAR_CORNER, FAR_CORNER);
    driver.settleMenu();
    expect(choiceOpen(session) && driver.state.phase === MarblePhase.Title, "a tap beside the rows starts nothing");
    expect(driver.click(driver.button(MarbleMenuAction.ClosePanel), PointerKind.Touch), "Back takes a tap");
    driver.settleMenu();
    expect(backOnMarathon(session), "it returns to Marathon");
    driver.click(driver.button(MarbleMenuAction.OpenMarathons), PointerKind.Touch);
    driver.settleMenu();
    driver.click(driver.marathonRow(EVERY_SET), PointerKind.Touch);
    expect(await driver.levelLoaded() && world.resources.get(MarbleMarathon).setIndex === EVERY_SET, "a tap on All worlds starts the full marathon");
    world.stop();
}

async function checkMoreWorlds(): Promise<void> {
    log("--- the choice follows the number of worlds in the config");
    const session = await startWithCleared(config => config.levels.length), {driver} = session, {config} = driver;
    config.levelSets = config.levelSets.flatMap(set => {
        const half = set.levelCount / HALVES;
        return [{...set, name: `${set.name}a`, levelCount: half}, {...set, name: `${set.name}b`, levelCount: half}];
    });
    expect(driver.openMarathonChoice(), "the choice opens");
    const text = session.screen();
    expect(config.levelSets.every((_, setIndex) => text.includes(marathonName(config, setIndex))) && fitsScreen(panelArea(session.world, CHOICE_PANEL), CELLS_SIZE.columns, CELLS_SIZE.rows), `${config.levelSets.length} worlds are listed and fit 80x24`);
    session.world.stop();
}

async function main(): Promise<void> {
    await checkFirstLock();
    await checkKeys();
    await checkPadAndTouch();
    await checkMoreWorlds();
    finishMarbleTest("marble marathon choice");
}

void main();
