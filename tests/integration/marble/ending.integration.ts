import {EntityQuery, NULL_ENTITY} from "../../../src/engine/core";
import {GamepadButton, Key, PointerKind} from "../../../src/engine/input";
import {LocalPosition} from "../../../src/engine/translation";
import {formatHudText} from "../../../src/engine/ui";
import {MarbleMarathon, MarbleMedal, MarblePhase, MarbleSettings, TitlePanel} from "../../../demo/marble/generated/resources";
import type {MarbleConfig} from "../../../demo/marble/generated/resources";
import configAsset from "../../../demo/marble/assets/config.asset.json";
import {Goal} from "../../../demo/marble/scripts/components";
import {leftToDoText} from "../../../demo/marble/scripts/endingTexts";
import {gemTotalTextOf} from "../../../demo/marble/scripts/levelCells";
import {secondsText} from "../../../demo/marble/scripts/levels";
import {EVERY_SET} from "../../../demo/marble/scripts/marathonCourses";
import {MarbleMenuAction, TitlePage} from "../../../demo/marble/scripts/menuComponents";
import {bestTimesTotalMs, marbleProgressOf} from "../../../demo/marble/scripts/progress";
import {noProgress} from "../../../demo/marble/scripts/saveDocument";
import type {MarbleProgressData} from "../../../demo/marble/scripts/saveDocument";
import {loadMarbleLevel} from "../../../demo/marble/scripts/sceneFlow";
import {sparkleCount, sparklesIn} from "../../support/marble/effects";
import {MARBLE_HINTS} from "../../support/marble/controlHints";
import {fitsScreen, panelArea, panelShown} from "../../support/uiPanels";
import {expect, finishMarbleTest, log} from "../../support/marble/report";
import {CELLS_SIZE, progressStore, record, startCellsMarble} from "../../support/marble/session";
import type {MarbleSession, SavedLevel} from "../../support/marble/session";

const HEADING = "GAME COMPLETE!";
const MADE_WITH = "Made with JsEngine";
const THANKS = "Thanks for playing!";
const ENDING_PANEL = "endingPanel";
const TITLE_PANEL = "titlePanel";
const RESULTS_PANEL = "resultsPanel";
const JINGLE_FILE = "newBest.wav";
const TITLE_MUSIC_FILE = "musicTitle.ogg";
const LEVEL_IDS: readonly string[] = configAsset.fields.levels.map(level => level.id);
const LAST_LEVEL = LEVEL_IDS.length - 1;
const EARLIER_LEVEL = LAST_LEVEL - 1;
const NO_LEVEL_SKIPPED = -1;
const ONE_LEVEL = 1;
const CLEARED_MS = 30000;
const FALLS = 2;
const NO_GEMS = 0;
const NO_QUITS = 0;
const NO_SPARKLES = 0;
const ONE_PLAY = 1;
const AT_REST = [0, 0] as const;
const SECOND_BURST_FRAMES = 60;
const FAR_CORNER = 1;
const STILL_OPEN_FRAMES = 10;

function clearedLevels(skippedLevel: number, medal: MarbleMedal = MarbleMedal.Silver, gems: number = NO_GEMS): SavedLevel[] {
    return LEVEL_IDS.filter((_, index) => index !== skippedLevel).map(id => record(id, CLEARED_MS, FALLS, medal, gems));
}

function startWithout(skippedLevel: number): Promise<MarbleSession> {
    return startCellsMarble(progressStore(clearedLevels(skippedLevel), LEVEL_IDS));
}

async function winLevel(session: MarbleSession, levelIndex: number): Promise<boolean> {
    const {driver, world} = session;
    loadMarbleLevel(world, levelIndex);
    if (!await driver.levelLoaded()) return false;
    driver.step();
    new EntityQuery(world, [Goal, LocalPosition]).stream({read: {position: LocalPosition}}).consume(({position}) => driver.placeMarble([position.x, position.z], AT_REST));
    return driver.stepUntil(() => driver.won) && driver.awaitResults();
}

function offered(session: MarbleSession, action: MarbleMenuAction): boolean {
    return session.driver.button(action) !== NULL_ENTITY;
}

function endingOpen(session: MarbleSession): boolean {
    return panelShown(session.world, ENDING_PANEL) && session.screen().includes(HEADING);
}

function press(session: MarbleSession, key: Key): void {
    session.driver.press(key);
    session.driver.settleMenu();
}

async function checkFirstCompletion(): Promise<void> {
    log("--- clearing the last open level leads to the ending");
    const session = await startWithout(LAST_LEVEL), {driver, world, hostCommands} = session, config = driver.config;
    expect(await driver.titleLoaded() && !offered(session, MarbleMenuAction.OpenEnding), "with one level left the title offers no Credits");
    expect(await winLevel(session, LAST_LEVEL), "the last level is won");
    expect(driver.focusedButton()?.action === MarbleMenuAction.OpenEnding && !offered(session, MarbleMenuAction.NextLevel), "the results focus See the ending in place of Next level");
    expect(session.screen().includes(config.results.allClearedText) && fitsScreen(panelArea(world, RESULTS_PANEL), CELLS_SIZE.columns, CELLS_SIZE.rows), "the results say every level is cleared and fit 80x24");
    const jinglesBefore = hostCommands.playsOf(JINGLE_FILE).length;
    press(session, Key.Enter);
    const text = session.screen(), progress = marbleProgressOf(world).data;
    expect(endingOpen(session) && !panelShown(world, RESULTS_PANEL), "Enter opens the ending and hides the results under it");
    expect(fitsScreen(panelArea(world, ENDING_PANEL), CELLS_SIZE.columns, CELLS_SIZE.rows) && text.includes(MARBLE_HINTS.ending.keys), "the ending and its key hint fit 80x24");
    expect(text.includes(formatHudText(config.ending.texts.clearedText, {count: LEVEL_IDS.length})), "it counts the levels");
    expect(text.includes(formatHudText(config.results.bestTotalText, {time: secondsText(bestTimesTotalMs(config, progress))})), "it totals the best times");
    expect(text.includes(formatHudText(config.ending.texts.medalText, {medal: config.medalNames.silver, count: LAST_LEVEL})), "it counts the medals of each kind");
    expect(text.includes(gemTotalTextOf(config, progress)) && text.includes(formatHudText(config.ending.texts.fallsText, {falls: progress.stats.falls})), "it shows the gems and the falls");
    expect(text.includes(leftToDoText(config, progress)), `it says what is left ("${leftToDoText(config, progress)}")`);
    expect(text.includes(MADE_WITH) && text.includes(THANKS), "it shows the credits");
    expect(hostCommands.playsOf(JINGLE_FILE).length === jinglesBefore + ONE_PLAY, "the ending plays one jingle");
    expect(sparkleCount(world) > NO_SPARKLES, `sparkles burst beside it (${sparkleCount(world)})`);
    driver.step(SECOND_BURST_FRAMES);
    expect(hostCommands.playsOf(TITLE_MUSIC_FILE).length > ONE_PLAY, "the title music comes back");

    press(session, Key.R);
    expect(endingOpen(session) && driver.state.phase === MarblePhase.Won, "R does not restart from the ending");
    press(session, Key.Escape);
    expect(!panelShown(world, ENDING_PANEL) && panelShown(world, RESULTS_PANEL) && driver.focusedButton()?.action === MarbleMenuAction.OpenEnding, "Esc goes back to the results");
    press(session, Key.Enter);
    expect(endingOpen(session) && driver.focusedButton()?.action === MarbleMenuAction.CloseEnding, "the ending opens again with Title focused");
    driver.press(Key.Enter);
    expect(await driver.titleLoaded() && driver.titlePage() === TitlePage.Front && !driver.state.endingOpen, "Title goes to the front page");
    expect(offered(session, MarbleMenuAction.OpenEnding), "the front page now offers Credits");
    session.world.stop();
}

async function checkCredits(): Promise<void> {
    log("--- the front page's Credits reopen the ending");
    const session = await startWithout(NO_LEVEL_SKIPPED), {driver, world} = session, config = driver.config;
    expect(await driver.titleLoaded(), "the title opens");
    press(session, Key.Up);
    expect(driver.focusedButton()?.action === MarbleMenuAction.OpenEnding && session.screen().includes(config.title.creditsDetailText), "Credits is the last front button and says what it holds");
    expect(session.screen().includes(MARBLE_HINTS.title.keys) && fitsScreen(panelArea(world, TITLE_PANEL), CELLS_SIZE.columns, CELLS_SIZE.rows), "the front page with Credits fits 80x24");
    press(session, Key.Enter);
    expect(endingOpen(session) && !panelShown(world, TITLE_PANEL) && driver.state.titlePanel === TitlePanel.Ending, "Enter opens the ending over the title");
    press(session, Key.Escape);
    expect(panelShown(world, TITLE_PANEL) && driver.focusedButton()?.action === MarbleMenuAction.OpenEnding && session.platform.quitCount === NO_QUITS, "Esc returns to the front page without quitting");
    press(session, Key.Enter);
    press(session, Key.Enter);
    expect(panelShown(world, TITLE_PANEL) && !panelShown(world, ENDING_PANEL) && driver.state.titlePanel === TitlePanel.None, "Title closes it too");
    press(session, Key.Enter);
    press(session, Key.Left);
    expect(driver.focusedButton()?.action === MarbleMenuAction.StartMarathon, "Left moves to Full marathon");
    driver.press(Key.Enter);
    expect(await driver.levelLoaded() && world.resources.get(MarbleMarathon).active && world.resources.get(MarbleMarathon).setIndex === EVERY_SET && !panelShown(world, ENDING_PANEL), "the full marathon starts from the ending");
    session.world.stop();
}

async function checkOffers(): Promise<void> {
    log("--- the results offer the ending on the clear that completes the game and on the last level afterwards");
    const session = await startWithout(EARLIER_LEVEL), {driver} = session;
    await driver.titleLoaded();
    expect(await winLevel(session, LAST_LEVEL) && !offered(session, MarbleMenuAction.OpenEnding), "the last level offers no ending while an earlier one is open");
    expect(await winLevel(session, EARLIER_LEVEL) && offered(session, MarbleMenuAction.OpenEnding) && !offered(session, MarbleMenuAction.NextLevel), "the clear that completes the game offers it on any level");
    expect(await winLevel(session, EARLIER_LEVEL) && !offered(session, MarbleMenuAction.OpenEnding) && offered(session, MarbleMenuAction.NextLevel), "replaying that level goes on to the next one");
    expect(await winLevel(session, LAST_LEVEL) && offered(session, MarbleMenuAction.OpenEnding), "replaying the last level offers the ending");
    press(session, Key.Enter);
    press(session, Key.Left);
    driver.press(Key.Enter);
    expect(await driver.levelLoaded() && session.world.resources.get(MarbleMarathon).active && !driver.state.endingOpen && !panelShown(session.world, RESULTS_PANEL), "Marathon starts from the ending after a level");
    session.world.stop();
}

async function checkPadAndTouch(): Promise<void> {
    log("--- a pad and touch work the ending, each with its own hint");
    const session = await startWithout(NO_LEVEL_SKIPPED), {driver, world} = session;
    await driver.titleLoaded();
    driver.connectPad();
    driver.tapPad(GamepadButton.DPadUp);
    driver.tapPad(GamepadButton.South);
    driver.settleMenu();
    expect(endingOpen(session) && session.screen().includes(MARBLE_HINTS.ending.pad), "A on Credits opens the ending with the pad hint");
    driver.tapPad(GamepadButton.DPadLeft);
    expect(driver.focusedButton()?.action === MarbleMenuAction.StartMarathon, "the D-pad moves between the buttons");
    driver.tapPad(GamepadButton.East);
    driver.settleMenu();
    expect(panelShown(world, TITLE_PANEL), "B goes back");
    expect(driver.click(driver.button(MarbleMenuAction.OpenEnding), PointerKind.Touch), "Credits takes a tap");
    driver.settleMenu();
    expect(endingOpen(session) && session.screen().includes(MARBLE_HINTS.ending.touch), "the tap opens the ending with the touch hint");
    driver.touchAt(FAR_CORNER, FAR_CORNER);
    driver.step(STILL_OPEN_FRAMES);
    expect(endingOpen(session), "a tap beside the buttons keeps it open");
    expect(driver.click(driver.button(MarbleMenuAction.CloseEnding), PointerKind.Touch), "Title takes a tap");
    driver.settleMenu();
    expect(panelShown(world, TITLE_PANEL), "the tap on Title goes back to the front page");
    session.world.stop();
}

async function checkReducedEffectsAndReset(): Promise<void> {
    log("--- reduced effects thin the sparkles, and a progress reset takes Credits away");
    const session = await startWithout(NO_LEVEL_SKIPPED), {driver, world} = session, config = driver.config;
    await driver.titleLoaded();
    world.resources.get(MarbleSettings).fullEffects = false;
    driver.focusButton(MarbleMenuAction.OpenEnding);
    press(session, Key.Enter);
    const expected = Math.round(sparklesIn(config.ending.burst) * config.reducedEffects.sparkleFraction);
    expect(sparkleCount(world) === expected, `a reduced burst has ${expected} sparkles (${sparkleCount(world)})`);
    press(session, Key.Escape);
    driver.focusButton(MarbleMenuAction.OpenSettings);
    press(session, Key.Enter);
    driver.focusButton(MarbleMenuAction.ResetProgress);
    press(session, Key.Enter);
    driver.focusButton(MarbleMenuAction.ConfirmReset);
    press(session, Key.Enter);
    press(session, Key.Escape);
    expect(panelShown(world, TITLE_PANEL) && !offered(session, MarbleMenuAction.OpenEnding), "after a reset the front page has no Credits");
    session.world.stop();
}

function progressWith(config: MarbleConfig, goldsMissing: number, gemsMissing: number, fullMarathons: number): MarbleProgressData {
    const progress = noProgress();
    config.levels.forEach((level, index) => {
        const medal = index < goldsMissing ? MarbleMedal.Bronze : MarbleMedal.Gold, gems = level.gemCount - (index < gemsMissing ? ONE_LEVEL : NO_GEMS);
        progress.records.set(level.id, record(level.id, CLEARED_MS, FALLS, medal, gems));
    });
    for (let run = NO_GEMS; run < fullMarathons; run++) progress.marathonRuns.push({timeMs: CLEARED_MS, falls: FALLS, gems: NO_GEMS, run, splitsMs: config.levels.map(() => CLEARED_MS)});
    progress.stats.marathonsFinished = fullMarathons + ONE_LEVEL;
    return progress;
}

async function checkLeftToDo(): Promise<void> {
    log("--- the ending names the golds and gems still missing");
    const session = await startWithout(NO_LEVEL_SKIPPED), config = session.driver.config, texts = config.ending.texts;
    const cases: readonly [golds: number, gems: number, marathons: number, text: string][] = [
        [5, 7, 1, "5 golds and 7 gems to go"],
        [1, 1, 1, "1 gold and 1 gem to go"],
        [2, 0, 1, "2 golds to go"],
        [0, 1, 1, "1 gem to go"],
        [2, 0, 0, formatHudText(texts.marathonOpenText, {left: "2 golds to go"})],
        [0, 0, 0, texts.perfectText],
    ];
    for (const [golds, gems, marathons, text] of cases) {
        const shown = leftToDoText(config, progressWith(config, golds, gems, marathons));
        expect(shown === text, `${golds} golds and ${gems} gems missing after ${marathons} full marathons and one world marathon reads "${text}" ("${shown}")`);
    }
    session.world.stop();
}

async function main(): Promise<void> {
    await checkFirstCompletion();
    await checkCredits();
    await checkOffers();
    await checkPadAndTouch();
    await checkReducedEffectsAndReset();
    await checkLeftToDo();
    finishMarbleTest("marble ending");
}

void main();
