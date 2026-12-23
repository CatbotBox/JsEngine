import {Key} from "../../../src/engine/input";
import {EntityQuery} from "../../../src/engine/core";
import {NOT_IN_TREE, UiRect, UiScreenFit, UiTreeIndex} from "../../../src/engine/ui";
import {MarbleMarathon, MarbleMedal, MarblePhase, MarbleRecord} from "../../../demo/marble/generated/config";
import {MarbleMenuAction} from "../../../demo/marble/scripts/menuComponents";
import {panelArea, panelEntity, panelShown} from "../../support/marble/panels";
import {expect, finishMarbleTest, log} from "../../support/marble/report";
import {progressStore, record, startPixelsMarble} from "../../support/marble/session";
import type {MarbleSession} from "../../support/marble/session";

const SMALLEST_SCREEN = {columns: 80, rows: 28};
const SMALLEST_FITTED_SCALE = 1;
const SCREEN_START = 0;
const TOLERANCE_UNITS = 0.01;
const MAX_OPENING_FRAMES = 60;
const LAYOUT_FRAMES = 5;
const LEVEL_COUNT = 24;
const FIRST_LEVEL = 0;
const LAST_LEVEL = LEVEL_COUNT - 1;
const FIRST_SET = 0;
const RUN_MS = 23400;
const EARLIER_BEST_MS = 31200;
const INTERSTITIAL_MS = 60000;
const CLEARED_MS = 30000;
const FALLS = 12;
const GEMS = 3;
const THIRD_PLACE = 2;
const WITH_ENTITIES = {includeEntity: true} as const;

interface Overflow {
    readonly name: string;
    readonly columns: number;
    readonly rows: number;
}

function outsideParts(session: MarbleSession, panelName: string): Overflow[] {
    const {world} = session, tree = world.resources.get(UiTreeIndex), panel = panelEntity(world, panelName), outside: Overflow[] = [];
    if (panel === undefined) return [{name: panelName, columns: Number.NaN, rows: Number.NaN}];
    const panelNode = tree.indexOf(panel), frame = panelArea(world, panelName);
    const right = Math.min(SMALLEST_SCREEN.columns, frame.x + frame.width), bottom = Math.min(SMALLEST_SCREEN.rows, frame.y + frame.height);
    const left = Math.max(SCREEN_START, frame.x), top = Math.max(SCREEN_START, frame.y);
    new EntityQuery(world, [UiRect]).stream({read: {rect: UiRect}}, WITH_ENTITIES).consume(({entity, rect}) => {
        const node = tree.indexOf(entity);
        if (node === NOT_IN_TREE || node < panelNode || node >= tree.subtreeEnd[panelNode]) return;
        const scale = tree.scaleOf(node);
        const columns = Math.max(left - rect.x * scale, (rect.x + rect.width) * scale - right), rows = Math.max(top - rect.y * scale, (rect.y + rect.height) * scale - bottom);
        if (columns > TOLERANCE_UNITS || rows > TOLERANCE_UNITS) outside.push({name: world.entityManager.nameOf(entity) ?? "unnamed", columns, rows});
    });
    return outside;
}

function expectFits(session: MarbleSession, panelName: string): void {
    const {driver, world} = session;
    for (let frame = 0; frame < MAX_OPENING_FRAMES && !panelShown(world, panelName); frame++) driver.step();
    driver.step(LAYOUT_FRAMES);
    const outside = outsideParts(session, panelName).map(part => `${part.name} by ${part.columns.toFixed(1)} columns, ${part.rows.toFixed(1)} rows`);
    expect(panelShown(world, panelName) && outside.length === 0, `${panelName} keeps every part inside itself and ${SMALLEST_SCREEN.columns}x${SMALLEST_SCREEN.rows} (${outside.join("; ")})`);
}

function open(session: MarbleSession, action: MarbleMenuAction): void {
    session.driver.focusButton(action);
    session.driver.tap(Key.Enter);
    session.driver.settleMenu();
}

function back(session: MarbleSession): void {
    session.driver.press(Key.Escape);
    session.driver.settleMenu();
}

async function checkTitlePanels(session: MarbleSession): Promise<void> {
    log("--- every panel of the title fits the smallest layout");
    const {driver, world} = session;
    expect(await driver.titleLoaded() && world.resources.get(UiScreenFit).fittedScale === SMALLEST_FITTED_SCALE, "the title opens on the smallest unshrunk layout");
    expectFits(session, "titlePanel");
    expectFits(session, "frontPage");
    open(session, MarbleMenuAction.OpenLevels);
    expectFits(session, "levelsPage");
    back(session);
    for (const [action, panel] of [
        [MarbleMenuAction.OpenRecords, "recordsPanel"],
        [MarbleMenuAction.OpenStats, "statsPanel"],
        [MarbleMenuAction.OpenMarathons, "marathonChoicePanel"],
        [MarbleMenuAction.OpenEnding, "endingPanel"],
        [MarbleMenuAction.OpenSettings, "settingsPanel"],
    ] as const) {
        open(session, action);
        expectFits(session, panel);
        if (action !== MarbleMenuAction.OpenSettings) back(session);
    }
    open(session, MarbleMenuAction.ResetProgress);
    expectFits(session, "resetConfirmPanel");
    back(session);
    back(session);
}

async function checkLevelPanels(session: MarbleSession): Promise<void> {
    log("--- every panel of a level fits the smallest layout");
    const {driver, world} = session;
    expect(await driver.startLevelFromTitle(FIRST_LEVEL), "the first level starts");
    driver.press(Key.Escape);
    expectFits(session, "pausePanel");
    back(session);
    const state = driver.state, marathon = world.resources.get(MarbleMarathon);
    const win = (levelIndex: number): void => {
        Object.assign(state, {phase: MarblePhase.Won, celebrationRemainingMs: 0, levelIndex, elapsedMs: RUN_MS, previousBestMs: EARLIER_BEST_MS, falls: FALLS, gems: GEMS, medal: MarbleMedal.Silver, record: MarbleRecord.NewBest, rank: THIRD_PLACE});
    };
    win(LAST_LEVEL);
    expectFits(session, "resultsPanel");
    state.phase = MarblePhase.Playing;
    driver.settleMenu();
    Object.assign(marathon, {active: true, setIndex: FIRST_SET, levelsDone: 1, finishedMs: RUN_MS, finishedFalls: FALLS, finishedGems: GEMS, interstitialRemainingMs: INTERSTITIAL_MS, rank: THIRD_PLACE});
    win(FIRST_LEVEL);
    expectFits(session, "marathonInterstitialPanel");
    state.phase = MarblePhase.Playing;
    driver.settleMenu();
    marathon.levelsDone = driver.config.levelSets[FIRST_SET].levelCount;
    win(FIRST_LEVEL);
    expectFits(session, "marathonResultsPanel");
}

async function main(): Promise<void> {
    const config = (await import("../../../demo/marble/assets/config.asset.json")).default.fields;
    const levels = config.levels.map(level => record(level.id, CLEARED_MS, FALLS, MarbleMedal.Silver, GEMS));
    const session = await startPixelsMarble(progressStore(levels, config.levels.map(level => level.id)), SMALLEST_SCREEN);
    await checkTitlePanels(session);
    await checkLevelPanels(session);
    session.world.stop();
    finishMarbleTest("marble panel fit");
}

void main();
