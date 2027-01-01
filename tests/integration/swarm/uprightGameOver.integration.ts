import {Key} from "../../../src/engine/input";
import {SwarmConfig, SwarmPhase} from "../../../demo/swarm/generated/resources";
import {shownTexts} from "../../support/onlineScores";
import {UPRIGHT_PHONE_SCREENS} from "../../support/phoneScreens";
import type {PhoneScreen} from "../../support/phoneScreens";
import {panelArea, problemsBesideCoveredEdges} from "../../support/uiPanels";
import type {PanelArea} from "../../support/uiPanels";
import {wrongButtonsUnderFinger} from "../../support/uiPointer";
import {expect, finishSwarmTest, log} from "../../support/swarm/report";
import {GAME_OVER_PANEL, HIGH_SCORES_PANEL, HIGHEST_WAVE, LARGEST_SCORE, siteWithWidestList, startOnlineWindow} from "../../support/swarm/onlineGame";
import type {OnlineSwarm} from "../../support/swarm/onlineGame";

const LONGEST_HINT = "clear wave 10 or later without a bomb";
const BEST_COMBO = 99999;
const MANY_PICKS = 9;
const READABLE_ROW_PX = 12;
const ROW_UNITS = 2;
const TWO_LINES = 2;
const ONE_FRAME = 1;
const NO_PROBLEMS = "";
const SCORES_HINT = "highScoresHint";
const UNLOCK_LINE = "gameOverUnlock";
const AUGMENT_LINES = "gameOverAugments";
const LABELS = "gameOverFacts.column1";
const TOASTS = "hudToasts";
const RUN_SCORE = "hudScore";
const ARENA_BORDER = "arenaBorder";
const LINE_BREAK = "\n";

function linesOf(game: OnlineSwarm, name: string): number {
    return shownTexts(game.world, name).join(LINE_BREAK).split(LINE_BREAK).length;
}

function rowPxOf(game: OnlineSwarm, phone: PhoneScreen, name: string): number {
    return panelArea(game.world, name).height * ROW_UNITS * phone.widthPx / game.size.columns / linesOf(game, name);
}

function bottomOf({y, height}: PanelArea): number {
    return y + height;
}

async function checkGameOver(phone: PhoneScreen): Promise<void> {
    log(`--- a run ends on ${phone.label}`);
    const game = await startOnlineWindow(siteWithWidestList(), phone), {world} = game, config = world.resources.get(SwarmConfig);
    for (const {unlock} of [...config.shipModels, ...config.difficulties]) if (unlock.hint !== NO_PROBLEMS) unlock.hint = LONGEST_HINT;
    await game.press(Key.H);
    expect(game.shows(HIGH_SCORES_PANEL), "the title shows the high scores");
    const listRowPx = rowPxOf(game, phone, SCORES_HINT);
    await game.press(Key.Escape);
    expect(await game.play(), "a run starts");
    const scoreInRun = panelArea(world, RUN_SCORE);
    Object.assign(game.driver.state, {augmentPicks: config.augments.list.map(() => MANY_PICKS), bestCombo: BEST_COMBO});
    await game.loseWith(LARGEST_SCORE, HIGHEST_WAVE);
    for (const name of [LABELS, AUGMENT_LINES, UNLOCK_LINE]) {
        const rowPx = rowPxOf(game, phone, name);
        expect(rowPx >= READABLE_ROW_PX && rowPx >= listRowPx, `${name} is as large as the high scores (${rowPx.toFixed(1)} and ${listRowPx.toFixed(1)} px a row)`);
    }
    expect(linesOf(game, UNLOCK_LINE) === TWO_LINES, `a long hint takes two lines (${shownTexts(world, UNLOCK_LINE).join().replaceAll(LINE_BREAK, " / ")})`);
    const problems = problemsBesideCoveredEdges(world, GAME_OVER_PANEL, game.size);
    expect(problems === NO_PROBLEMS, `the fullest game over stays clear of the notch and the home bar (${problems})`);
    const wrong = await wrongButtonsUnderFinger(world, GAME_OVER_PANEL, () => game.step(ONE_FRAME));
    expect(wrong.length === 0, `a finger presses the button it is on (${wrong.join("; ")})`);
    const toastBottom = bottomOf(panelArea(world, TOASTS)), panelBottom = bottomOf(panelArea(world, GAME_OVER_PANEL));
    expect(toastBottom > panelBottom, `a toast has room below the panel (rows ${panelBottom.toFixed(1)} to ${toastBottom.toFixed(1)})`);
    await game.press(Key.R);
    expect(await game.waitFor(SwarmPhase.Playing), "R starts the next run");
    await game.step(ONE_FRAME);
    const score = panelArea(world, RUN_SCORE), border = panelArea(world, ARENA_BORDER);
    expect(score.y === scoreInRun.y && score.y >= border.y, `the score is back inside the arena (row ${score.y.toFixed(1)}, arena from ${border.y.toFixed(1)})`);
    world.stop();
}

async function main(): Promise<void> {
    for (const phone of UPRIGHT_PHONE_SCREENS) await checkGameOver(phone);
    finishSwarmTest("swarm game over on upright phones");
}

void main();
