import type {DebugWorld, Entity} from "../../../src/engine/core";
import {Key} from "../../../src/engine/input";
import {MemorySaveDataStore, SaveData} from "../../../src/engine/saveData";
import {NOT_IN_TREE, UiText, UiTreeIndex} from "../../../src/engine/ui";
import type {PixelPresenterSize} from "../../../src/backends/pixels";
import {SwarmConfig, SwarmPhase} from "../../../demo/swarm/generated/resources";
import {swarmProgressOf} from "../../../demo/swarm/scripts/progress/progress";
import {SwarmTip} from "../../../demo/swarm/scripts/ui/hud/tipDisplay";
import {pixelsPerColumnIn} from "../../../demo/swarm/scripts/ui/look/uiSpace";
import {hudOf, nodeText} from "../../support/swarm/hudNodes";
import {expect, finishSwarmTest, log} from "../../support/swarm/report";
import {
    DESKTOP, EDITOR_PANEL, LONG_PHONE, LONG_PHONE_COVERED_EDGES, PHONE_BETWEEN_TOUCH_CONTROLS, rectOf, runInWindow, runWithCoveredEdges, SHORT_PHONE_ABOVE_TOUCH_CONTROLS, SMALL_WINDOW, UPRIGHT_PHONE, WIDE_SMALL_WINDOW,
} from "../../support/swarm/sizedRuns";
import type {SwarmRun, SwarmWindowRun} from "../../support/swarm/sizedRuns";
import {FRAME_MS, RESTART_FRAMES, SAFE_LIVES, SETTLE_FRAMES} from "../../support/swarm/testConstants";

const TALLEST_CHOICE: readonly number[] = [13, 12, 1];
const SHORTEST_CHOICE: readonly number[] = [3, 7, 9];
const WATCHED_FRAMES = 30;
const EXTRA_FRAMES = 2;
const NO_FRAMES = 0;
const NO_TIPS = 0;
const TALL_INTRO_LINES = 30;
const LINE_BREAK = "\n";
const PANELS = ["banner", "bossIntro", "augmentChoice", "gameOver"] as const;

enum TipVisibility {
    Shown = "shows the tip in full",
    Hidden = "hides the tip",
}

const WINDOWS: readonly (readonly [PixelPresenterSize, TipVisibility])[] = [
    [EDITOR_PANEL, TipVisibility.Hidden], [SMALL_WINDOW, TipVisibility.Hidden], [PHONE_BETWEEN_TOUCH_CONTROLS, TipVisibility.Hidden],
    [UPRIGHT_PHONE, TipVisibility.Hidden], [SHORT_PHONE_ABOVE_TOUCH_CONTROLS, TipVisibility.Hidden],
    [WIDE_SMALL_WINDOW, TipVisibility.Shown], [DESKTOP, TipVisibility.Shown],
];

function choose({driver}: SwarmRun, choices: readonly number[]): void {
    driver.state.phase = SwarmPhase.Choosing;
    driver.state.augmentChoices = [...choices];
}

function isDrawn(world: DebugWorld, node: Entity): boolean {
    return world.resources.get(UiTreeIndex).indexOf(node) !== NOT_IN_TREE;
}

function tipVisibility(world: DebugWorld): TipVisibility {
    return isDrawn(world, hudOf(world)!.tip) ? TipVisibility.Shown : TipVisibility.Hidden;
}

function verticalPx(world: DebugWorld, node: Entity): {readonly top: number, readonly bottom: number} {
    const {y, height} = rectOf(world, node), pixels = pixelsPerColumnIn(world, node);
    return {top: y * pixels, bottom: (y + height) * pixels};
}

function overlapsAPanel(world: DebugWorld): boolean {
    const hud = hudOf(world)!, tip = verticalPx(world, hud.tip);
    return PANELS.map(panel => hud[panel]).filter(panel => isDrawn(world, panel)).some(panel => {
        const {top, bottom} = verticalPx(world, panel);
        return top < tip.bottom && tip.top < bottom;
    });
}

function overlappingFrames({world, driver}: SwarmRun, frames: number): number {
    let overlapping = NO_FRAMES;
    for (let frame = 0; frame < frames; frame++) {
        driver.step();
        if (tipVisibility(world) === TipVisibility.Shown && overlapsAPanel(world)) overlapping++;
    }
    return overlapping;
}

function tipShownMs(world: DebugWorld): number {
    return world.resources.get(SwarmConfig).hud.tips.augment.shownMs;
}

function showsTip(world: DebugWorld, tip: SwarmTip): boolean {
    const [line] = world.resources.get(SwarmConfig).hud.tips[tip].lines, words = line.split("{")[0];
    return tipVisibility(world) === TipVisibility.Shown && nodeText(world, hudOf(world)!.tipText).startsWith(words);
}

function checkWindow(run: SwarmWindowRun, expected: TipVisibility): void {
    const {label, world, driver} = run;
    expect(overlappingFrames(run, WATCHED_FRAMES) === NO_FRAMES, `${label}: the first tip never overlaps the wave banner`);
    choose(run, TALLEST_CHOICE);
    const overlapping = overlappingFrames(run, WATCHED_FRAMES);
    expect(tipVisibility(world) === expected && overlapping === NO_FRAMES, `${label} ${expected} while the tallest choice is open, on every frame (${tipVisibility(world)}, ${overlapping} overlapping)`);
    choose(run, SHORTEST_CHOICE);
    expect(overlappingFrames(run, WATCHED_FRAMES) === NO_FRAMES, `${label}: a tip beside the shortest choice does not overlap it (${tipVisibility(world)})`);
    driver.state.phase = SwarmPhase.GameOver;
    expect(overlappingFrames(run, WATCHED_FRAMES) === NO_FRAMES && tipVisibility(world) === TipVisibility.Hidden, `${label}: the game over panel shows no tip`);
    world.stop();
}

async function checkBossIntro(): Promise<void> {
    log("--- the boss intro follows the same rule");
    const run = await runInWindow(EDITOR_PANEL), {world, driver} = run, intro = hudOf(world)!.bossIntro;
    driver.step(SETTLE_FRAMES);
    expect(showsTip(world, SwarmTip.Move), "the move tip shows before the intro");
    world.entityManager.getComponent<UiText>(intro, UiText)!.text = LINE_BREAK.repeat(TALL_INTRO_LINES);
    world.entityManager.setEnabledState(intro, true);
    const overlapping = overlappingFrames(run, WATCHED_FRAMES);
    expect(overlapping === NO_FRAMES && tipVisibility(world) === TipVisibility.Hidden, "an intro that reaches the tip hides it");
    world.entityManager.setEnabledState(intro, false);
    driver.step();
    expect(showsTip(world, SwarmTip.Move), "the tip returns once the intro is gone");
    world.stop();
}

function restart({driver}: SwarmRun): void {
    driver.state.phase = SwarmPhase.GameOver;
    driver.step(SETTLE_FRAMES);
    driver.runUntil(() => driver.state.phase === SwarmPhase.Playing, () => driver.tap(Key.R));
    driver.state.lives = SAFE_LIVES;
    driver.step(RESTART_FRAMES);
}

function resizeTo({presenter, driver}: SwarmWindowRun, {widthPx, heightPx}: PixelPresenterSize): void {
    presenter.resize(widthPx, heightPx);
    driver.step(SETTLE_FRAMES);
}

async function checkSeenTips(): Promise<void> {
    log("--- a tip hidden the whole time is not seen");
    const store = new MemorySaveDataStore(), run = await runInWindow(EDITOR_PANEL, store), {world, driver} = run, progress = swarmProgressOf(world);
    choose(run, TALLEST_CHOICE);
    driver.step(Math.ceil(tipShownMs(world) / FRAME_MS) + EXTRA_FRAMES);
    driver.state.phase = SwarmPhase.Playing;
    driver.step(SETTLE_FRAMES);
    expect(!showsTip(world, SwarmTip.Augment), "closing the choice does not bring its hidden tip up afterwards");
    restart(run);
    expect(progress.seenTips && [...progress.hiddenTips].join() === SwarmTip.Augment, `the end of the run leaves only the augment tip unseen (${[...progress.hiddenTips].join()})`);
    expect(tipVisibility(world) === TipVisibility.Hidden, "the next run does not repeat the move tip");
    await world.resources.get(SaveData).flush();

    const later = await runInWindow(DESKTOP, store);
    later.driver.step(SETTLE_FRAMES);
    expect(tipVisibility(later.world) === TipVisibility.Hidden, "a later session on the same save does not repeat the move tip");
    choose(later, TALLEST_CHOICE);
    later.driver.step(SETTLE_FRAMES);
    expect(showsTip(later.world, SwarmTip.Augment), "a later session with room for it shows the augment tip");
    later.world.stop();

    choose(run, TALLEST_CHOICE);
    driver.step(SETTLE_FRAMES);
    const hiddenWhileSmall = tipVisibility(world) === TipVisibility.Hidden;
    resizeTo(run, DESKTOP);
    expect(hiddenWhileSmall && showsTip(world, SwarmTip.Augment) && !overlapsAPanel(world), "making the window larger while the choice is open shows the waiting tip");
    resizeTo(run, EDITOR_PANEL);
    expect(tipVisibility(world) === TipVisibility.Hidden, "making it small again hides the tip");
    restart(run);
    expect(progress.hiddenTips.size === NO_TIPS, "a tip that showed for part of the choice counts as seen");
    choose(run, TALLEST_CHOICE);
    resizeTo(run, DESKTOP);
    expect(tipVisibility(world) === TipVisibility.Hidden, "a seen tip does not show again");
    world.stop();
}

async function main(): Promise<void> {
    log("--- Swarm tips and panels");
    for (const [size, expected] of WINDOWS) checkWindow(await runInWindow(size), expected);
    checkWindow(await runWithCoveredEdges(LONG_PHONE, LONG_PHONE_COVERED_EDGES), TipVisibility.Shown);
    await checkBossIntro();
    await checkSeenTips();
    finishSwarmTest("swarm tip room");
}

void main();
