import {Key} from "../../../src/engine/input";
import {MemorySaveDataStore} from "../../../src/engine/saveData";
import {startMarathon} from "../../../demo/marble/scripts/marathon";
import {EVERY_SET} from "../../../demo/marble/scripts/marathonCourses";
import {MarbleMenuAction} from "../../../demo/marble/scripts/menuComponents";
import {playFirstRoll} from "../../support/marble/levelRoutes";
import {glazed} from "../../support/marble/panels";
import {panelEntity, panelShown} from "../../support/uiPanels";
import {expect, finishMarbleTest, log} from "../../support/marble/report";
import {startCellsMarble, startPixelsMarble} from "../../support/marble/session";
import type {MarbleSession} from "../../support/marble/session";

const FIRST_LEVEL = 0;
const MAX_OPENING_FRAMES = 10;
const CLOCK_RUNNING_FRAMES = 10;
const DOUBLE_BORDER_CORNER = "╔";
const SETTINGS_PANEL = "settingsPanel";
const PAUSE_PANEL = "pausePanel";
const RESET_PANEL = "resetConfirmPanel";
const ABANDON_PANEL = "abandonConfirmPanel";

function opensGlazed(session: MarbleSession, name: string): boolean {
    const {driver, world} = session;
    for (let frame = 0; frame < MAX_OPENING_FRAMES && !panelShown(world, name); frame++) driver.step();
    return panelShown(world, name) && glazed(world, name);
}

function open(session: MarbleSession, action: MarbleMenuAction): void {
    session.driver.focusButton(action);
    session.driver.tap(Key.Enter);
    session.driver.step();
}

function closeWithEscape(session: MarbleSession): void {
    session.driver.settleMenu();
    session.driver.press(Key.Escape);
    session.driver.settleMenu();
}

async function checkTitlePanels(session: MarbleSession): Promise<void> {
    log("--- the records, stats, settings and reset panels are glass from the first frame they are laid out");
    const {driver, world} = session;
    expect(await driver.titleLoaded() && glazed(world, "frontPage"), "the title menu is glass");
    for (const [action, name] of [[MarbleMenuAction.OpenRecords, "recordsPanel"], [MarbleMenuAction.OpenStats, "statsPanel"]] as const) {
        open(session, action);
        expect(opensGlazed(session, name), `${name} is glass on its first frame`);
        expect(!panelShown(world, "titlePanel"), `${name} hides the title panel under it`);
        closeWithEscape(session);
    }
    open(session, MarbleMenuAction.OpenSettings);
    expect(opensGlazed(session, SETTINGS_PANEL), "the settings panel is glass on its first frame");
    driver.settleMenu();
    open(session, MarbleMenuAction.ResetProgress);
    expect(opensGlazed(session, RESET_PANEL) && !panelShown(world, SETTINGS_PANEL), "the reset question is glass and hides the settings under it");
    closeWithEscape(session);
    expect(panelShown(world, SETTINGS_PANEL) && driver.focusedButton()?.action === MarbleMenuAction.ResetProgress, "Esc brings the settings back with Reset progress focused");
    closeWithEscape(session);
}

async function checkLevelPanels(session: MarbleSession): Promise<void> {
    log("--- the pause, results, abandon and interstitial panels are glass from the first frame they are laid out");
    const {driver, world} = session;
    expect(await driver.startLevelFromTitle(FIRST_LEVEL), "the first level starts");
    driver.tap(Key.Escape);
    driver.step();
    expect(opensGlazed(session, PAUSE_PANEL), "the pause panel is glass on its first frame");
    driver.settleMenu();
    open(session, MarbleMenuAction.OpenSettings);
    expect(opensGlazed(session, SETTINGS_PANEL) && !panelShown(world, PAUSE_PANEL), "the settings hide the pause panel under them");
    closeWithEscape(session);
    closeWithEscape(session);
    playFirstRoll(driver);
    driver.release();
    driver.stepUntil(() => panelEntity(world, "resultsPanel") !== undefined);
    expect(opensGlazed(session, "resultsPanel"), "the results panel is glass on its first frame");

    startMarathon(world, EVERY_SET);
    expect(await driver.levelLoaded(), "a marathon starts");
    driver.step(CLOCK_RUNNING_FRAMES);
    driver.press(Key.Escape);
    driver.settleMenu();
    open(session, MarbleMenuAction.LevelSelect);
    expect(opensGlazed(session, ABANDON_PANEL) && !panelShown(world, PAUSE_PANEL), "the abandon question is glass and hides the pause panel under it");
    closeWithEscape(session);
    expect(panelShown(world, PAUSE_PANEL) && driver.focusedButton()?.action === MarbleMenuAction.LevelSelect, "Esc brings the pause panel back with Level select focused");
    closeWithEscape(session);
    playFirstRoll(driver);
    driver.release();
    driver.stepUntil(() => panelEntity(world, "marathonInterstitialPanel") !== undefined);
    expect(opensGlazed(session, "marathonInterstitialPanel"), "the marathon interstitial is glass on its first frame");
}

async function checkCellsBorders(): Promise<void> {
    log("--- on cells the panels keep their borders");
    const session = await startCellsMarble(new MemorySaveDataStore()), {driver, world} = session;
    expect(await driver.titleLoaded(), "the title opens on cells");
    open(session, MarbleMenuAction.OpenSettings);
    driver.settleMenu();
    expect(panelShown(world, SETTINGS_PANEL) && !glazed(world, SETTINGS_PANEL) && session.screen().includes(DOUBLE_BORDER_CORNER), "the settings panel keeps its double border");
    world.stop();
}

async function main(): Promise<void> {
    const session = await startPixelsMarble(new MemorySaveDataStore());
    await checkTitlePanels(session);
    await checkLevelPanels(session);
    session.world.stop();
    await checkCellsBorders();
    finishMarbleTest("marble glass panels");
}

void main();
