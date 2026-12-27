import {EntityQuery} from "../../../src/engine/core";
import type {Component, ComponentCtor, DebugWorld} from "../../../src/engine/core";
import {NO_COVERED_SCREEN_EDGES, ScreenSafeArea, TextColor} from "../../../src/engine/rendering";
import {formatHudText, UiText} from "../../../src/engine/ui";
import {MarbleMarathon, MarbleMedal} from "../../../demo/marble/generated/config";
import {GemCountText, MedalPaceText} from "../../../demo/marble/scripts/components";
import {LEVEL_NUMBER_OFFSET, secondsText} from "../../../demo/marble/scripts/levels";
import {medalTimeMs} from "../../../demo/marble/scripts/progress";
import {loadMarbleLevel, loadMarbleTitle} from "../../../demo/marble/scripts/sceneFlow";
import {expect, finishMarbleTest, log} from "../../support/marble/report";
import {CELLS_SIZE, progressStore, startCellsMarble} from "../../support/marble/session";
import type {MarbleSession} from "../../support/marble/session";
import {fitsScreen, panelArea} from "../../support/marble/panels";

const FIRST_LEVEL = 0;
const ONE_GEM = 1;
const JUST_PAST_MS = 100;
const LONG_RUN_MS = 599900;
const MANY_FALLS = 99;
const SETTLE_FRAMES = 5;
const STATUS_ROW = 0;
const PACE_ROW = 1;
const LINE_BREAK = "\n";
const NO_TEXT = "";
const NO_LABEL: ShownLabel = {text: NO_TEXT, color: TextColor.DEFAULT};
const GEM_LABEL = "gemCount";
const STATUS_LABEL = "status";
const COVERED_COLUMNS = 6;
const TIMED_MEDALS: readonly MarbleMedal[] = [MarbleMedal.Gold, MarbleMedal.Silver, MarbleMedal.Bronze];

interface ShownLabel {
    readonly text: string;
    readonly color: TextColor;
}

function labelOf(world: DebugWorld, marker: ComponentCtor<Component>): ShownLabel {
    let found = NO_LABEL;
    new EntityQuery(world, [marker, UiText]).stream({read: {label: UiText}}).consume(row => {
        found = {text: row.label.text, color: row.label.foreground};
    });
    return found;
}

function rowOf(session: MarbleSession, row: number): string {
    return session.screen().split(LINE_BREAK)[row] ?? NO_TEXT;
}

function checkPaceSteps(session: MarbleSession): void {
    log("--- the pace line names the best medal still in reach and steps down as the targets pass");
    const {driver, world} = session, config = driver.config, times = config.levels[FIRST_LEVEL].medalTimes;
    for (const medal of TIMED_MEDALS) {
        const target = medalTimeMs(times, medal), text = formatHudText(config.hudPace.paceText, {medal: config.medalNames[medal], time: secondsText(target)});
        driver.step();
        const pace = labelOf(world, MedalPaceText);
        expect(pace.text === text && pace.color === config.medalColors[medal], `at ${secondsText(driver.state.elapsedMs)} s the pace line shows "${text}" in the ${medal} colour ("${pace.text}")`);
        expect(rowOf(session, PACE_ROW).includes(text), `"${text}" is on the screen under the status line`);
        driver.state.elapsedMs = target + JUST_PAST_MS;
    }
    driver.step();
    expect(labelOf(world, MedalPaceText).text === NO_TEXT, "past the bronze time the pace line is empty");
}

function checkGemTint(session: MarbleSession): void {
    log("--- the gem count changes colour once every gem is found");
    const {driver, world} = session, config = driver.config, total = config.levels[FIRST_LEVEL].gemCount;
    driver.state.gems = ONE_GEM;
    driver.step();
    const some = labelOf(world, GemCountText);
    driver.state.gems = total;
    driver.step();
    const all = labelOf(world, GemCountText);
    expect(some.text === formatHudText(config.hudPace.gemsText, {gems: ONE_GEM, total}) && some.color !== config.hudPace.allGemsColor, `"${some.text}" keeps the plain colour`);
    expect(all.text === formatHudText(config.hudPace.gemsText, {gems: total, total}) && all.color === config.hudPace.allGemsColor, `"${all.text}" is tinted`);
}

function checkGemsBesideCoveredEdge(session: MarbleSession): void {
    log("--- the gem count keeps its place after the status line when the screen's left edge is covered");
    const {driver, world} = session, safeArea = world.resources.getOrCreate(ScreenSafeArea);
    const placesWith = (left: number) => {
        safeArea.cover({...NO_COVERED_SCREEN_EDGES, left});
        driver.step(SETTLE_FRAMES);
        return {status: panelArea(world, STATUS_LABEL).x, gems: panelArea(world, GEM_LABEL).x};
    };
    const usual = placesWith(NO_COVERED_SCREEN_EDGES.left), moved = placesWith(COVERED_COLUMNS / CELLS_SIZE.columns), back = placesWith(NO_COVERED_SCREEN_EDGES.left);
    expect(moved.status === usual.status + COVERED_COLUMNS && moved.gems === usual.gems + COVERED_COLUMNS, `both move right by the ${COVERED_COLUMNS} covered columns (status ${usual.status} to ${moved.status}, gems ${usual.gems} to ${moved.gems})`);
    expect(back.status === usual.status && back.gems === usual.gems, "and back once nothing is covered");
}

async function checkEveryLevelFits(session: MarbleSession): Promise<void> {
    log("--- the longest status line still fits 80 columns on every level");
    const {driver, world} = session, config = driver.config;
    let fitting = 0;
    for (let index = 0; index < config.levels.length; index++) {
        loadMarbleLevel(world, index);
        if (!await driver.levelLoaded()) continue;
        driver.state.elapsedMs = LONG_RUN_MS;
        driver.state.falls = MANY_FALLS;
        driver.step(SETTLE_FRAMES);
        const total = config.levels[index].gemCount, row = rowOf(session, STATUS_ROW);
        if (fitsScreen(panelArea(world, GEM_LABEL), CELLS_SIZE.columns, CELLS_SIZE.rows) && row.includes(`Falls ${MANY_FALLS}   ${formatHudText(config.hudPace.gemsText, {gems: driver.state.gems, total})}`)) fitting++;
    }
    expect(fitting === config.levels.length, `the status line and gem count fit on ${fitting} of ${config.levels.length} levels`);
}

async function checkMarathonHidesPace(session: MarbleSession): Promise<void> {
    log("--- a marathon shows its running total in place of the pace line");
    const {driver, world} = session, config = driver.config;
    world.resources.get(MarbleMarathon).active = true;
    loadMarbleLevel(world, FIRST_LEVEL);
    expect(await driver.levelLoaded(), "a marathon level starts");
    driver.step(SETTLE_FRAMES);
    const row = rowOf(session, PACE_ROW);
    expect(labelOf(world, MedalPaceText).text === NO_TEXT && !row.includes(config.medalNames.gold), "there is no level medal pace");
    expect(row.includes(`Marathon ${FIRST_LEVEL + LEVEL_NUMBER_OFFSET}/${config.levels.length}`), `the marathon status has the row ("${row.trim()}")`);
}

async function checkTitleHasNoLabels(session: MarbleSession): Promise<void> {
    log("--- the gem count and pace line leave with the level");
    const {driver, world} = session;
    loadMarbleTitle(world);
    expect(await driver.titleLoaded(), "the title opens");
    expect(labelOf(world, GemCountText) === NO_LABEL && labelOf(world, MedalPaceText) === NO_LABEL, "the title shows neither");
    loadMarbleLevel(world, FIRST_LEVEL);
    expect(await driver.levelLoaded(), "the first level starts again");
    driver.step(SETTLE_FRAMES);
    expect(labelOf(world, GemCountText).text !== NO_TEXT && labelOf(world, MedalPaceText).text !== NO_TEXT, "both are back in the level");
}

async function main(): Promise<void> {
    const session = await startCellsMarble(progressStore([], []));
    expect(await session.driver.startLevelFromTitle(FIRST_LEVEL), "the first level starts");
    session.driver.step(SETTLE_FRAMES);
    checkPaceSteps(session);
    checkGemTint(session);
    checkGemsBesideCoveredEdge(session);
    await checkEveryLevelFits(session);
    await checkMarathonHidesPace(session);
    await checkTitleHasNoLabels(session);
    session.world.stop();
    finishMarbleTest("marble pace");
}

void main();
