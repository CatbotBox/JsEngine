import {EntityQuery} from "../../../src/engine/core";
import type {DebugWorld} from "../../../src/engine/core";
import {GamepadAxis, Key} from "../../../src/engine/input";
import type {MemorySaveDataStore} from "../../../src/engine/saveData";
import {formatHudText} from "../../../src/engine/ui";
import type {MarbleConfig} from "../../../demo/marble/generated/resources";
import {TipBanner} from "../../../demo/marble/scripts/components";
import {MarbleMenuAction} from "../../../demo/marble/scripts/menuComponents";
import {noProgress, PROGRESS_DOCUMENT} from "../../../demo/marble/scripts/saveDocument";
import {loadMarbleLevel} from "../../../demo/marble/scripts/sceneFlow";
import {EVERY_TIP, MarbleTip, MarbleTipSystem} from "../../../demo/marble/scripts/tips";
import {playFirstRoll, playLanes} from "../../support/marble/levelRoutes";
import {playClockwork} from "../../support/marble/world2Routes";
import {expect, finishMarbleTest, log} from "../../support/marble/report";
import {CELLS_SIZE, progressStore, startCellsMarble} from "../../support/marble/session";
import type {MarbleSession} from "../../support/marble/session";

const FIRST_ROLL_LEVEL = 0;
const LANES_LEVEL = 1;
const CLOCKWORK_LEVEL = 11;
const UNLOCKED_LEVELS = ["lanes", "clockwork"];
const LANES_TIPS: readonly MarbleTip[] = [MarbleTip.MovingPlatform, MarbleTip.Checkpoint, MarbleTip.Gem];
const KEYS_RESTART = "R";
const PAD_RESTART = "Y";
const STICK_NUDGE = 0.6;
const STICK_AT_REST = 0;
const MOST_BANNERS = 1;
const PAUSED_FRAMES = 30;
const NO_TIPS = 0;
const WITH_DISABLED = {includeDisabled: true} as const;
const NOTHING_MORE = () => undefined;
const NOT_CAPTURED = "not captured";
const BANNER_DRAW_FRAMES = 2;

interface TipShowing {
    readonly tip: MarbleTip;
    readonly queuedBehind: readonly MarbleTip[];
}

interface TipWatch {
    readonly shown: TipShowing[];
    mostBanners: number;
    queuedWhileShowing: boolean;
}

interface SavedTipsDocument {
    readonly version: number;
    readonly data: {readonly seenTips?: readonly string[]};
}

function tipSystemOf(world: DebugWorld): MarbleTipSystem {
    const system = world.tryGetSystem(MarbleTipSystem);
    if (system === undefined) throw new Error("marble runs no tip system");
    return system;
}

function bannerCount(world: DebugWorld): number {
    let count = 0;
    new EntityQuery(world, [TipBanner]).stream({read: {banner: TipBanner}}, WITH_DISABLED).consume(() => {
        count++;
    });
    return count;
}

function watchTips(session: MarbleSession, alsoEachStep: () => void = NOTHING_MORE): TipWatch {
    const system = tipSystemOf(session.world), watch: TipWatch = {shown: [], mostBanners: NO_TIPS, queuedWhileShowing: false};
    let previous: MarbleTip | undefined;
    session.driver.observeSteps(() => {
        const current = system.currentTip;
        if (current !== undefined && current !== previous) watch.shown.push({tip: current, queuedBehind: [...system.queuedTips]});
        if (current !== undefined && system.queuedTips.length > NO_TIPS) watch.queuedWhileShowing = true;
        watch.mostBanners = Math.max(watch.mostBanners, bannerCount(session.world));
        previous = current;
        alsoEachStep();
    });
    return watch;
}

function tipLine(config: MarbleConfig, tip: MarbleTip, restart: string): string {
    return formatHudText(config.tips.bannerText, {tip: formatHudText(config.tips.texts[tip], {restart})}).trim();
}

async function savedTips(session: MarbleSession, store: MemorySaveDataStore): Promise<readonly string[]> {
    await session.saveData.flush();
    const text = store.texts.get(PROGRESS_DOCUMENT.key);
    return text === undefined ? [] : (JSON.parse(text) as SavedTipsDocument).data.seenTips ?? [];
}

async function startLevel(session: MarbleSession, levelIndex: number): Promise<boolean> {
    loadMarbleLevel(session.world, levelIndex);
    return session.driver.levelLoaded();
}

function checkTipsFitCells(config: MarbleConfig): void {
    const widest = Math.max(...EVERY_TIP.flatMap(tip => [config.tips.controls.restart.keys, config.tips.controls.restart.pad, config.tips.controls.restart.touch].map(restart => tipLine(config, tip, restart).length)));
    expect(widest <= CELLS_SIZE.columns, `every tip fits one ${CELLS_SIZE.columns}-column line on every device (widest ${widest})`);
}

async function checkFirstEncounters(store: MemorySaveDataStore): Promise<void> {
    log("--- a tip shows once, the first time the marble comes near a new piece");
    const session = await startCellsMarble(store), {driver, world} = session, config = driver.config, system = tipSystemOf(world);
    checkTipsFitCells(config);
    expect(await driver.titleLoaded(), "the title loads");
    expect(await startLevel(session, LANES_LEVEL), "Lanes starts");
    driver.step();
    expect(system.currentTip === undefined && bannerCount(world) === NO_TIPS, "no tip shows at the start pad");
    let checkpointLine = "", padLine = "", pausedLine = "", resumedLine = "";
    const checkpointShown = () => {
        if (system.currentTip !== MarbleTip.Checkpoint || checkpointLine !== "") return;
        checkpointLine = NOT_CAPTURED;
        driver.step(BANNER_DRAW_FRAMES);
        checkpointLine = session.screen();
        driver.connectPad();
        driver.tiltStick(GamepadAxis.LeftX, STICK_NUDGE);
        driver.tiltStick(GamepadAxis.LeftX, STICK_AT_REST);
        driver.step(BANNER_DRAW_FRAMES);
        padLine = session.screen();
        driver.press(Key.Escape);
        driver.step(PAUSED_FRAMES);
        pausedLine = session.screen();
        driver.press(Key.Escape);
        driver.step(BANNER_DRAW_FRAMES);
        resumedLine = session.screen();
    };
    const watch = watchTips(session, checkpointShown);
    expect(playLanes(driver) && driver.won, "Lanes is played to the goal");
    driver.stopObservingSteps();
    const shownTips = watch.shown.map(showing => showing.tip);
    expect(shownTips.join() === LANES_TIPS.join(), `the platform, checkpoint and gem tips show once each, in the order met (${shownTips.join(", ")})`);
    expect(watch.mostBanners === MOST_BANNERS, `one tip banner at a time (${watch.mostBanners})`);
    expect(checkpointLine.includes(tipLine(config, MarbleTip.Checkpoint, KEYS_RESTART)), "the checkpoint tip names the restart key on a keyboard");
    expect(padLine.includes(tipLine(config, MarbleTip.Checkpoint, PAD_RESTART)), "it names the pad button once the pad is used");
    expect(!pausedLine.includes(config.tips.texts.checkpoint.slice(0, config.tips.texts.checkpoint.indexOf("{"))) && resumedLine.includes(tipLine(config, MarbleTip.Checkpoint, KEYS_RESTART)), "the pause menu hides the tip, and resuming with Esc shows it again with the key");
    expect(driver.state.paused === false, "the tips never pause the game");
    const saved = await savedTips(session, store);
    expect(LANES_TIPS.every(tip => saved.includes(tip)) && saved.length === LANES_TIPS.length, `the seen tips are saved (${saved.join(", ")})`);

    log("--- a tip already seen stays quiet on the next level");
    expect(await startLevel(session, FIRST_ROLL_LEVEL), "First Roll starts");
    const firstRoll = watchTips(session);
    expect(playFirstRoll(driver) && driver.won, "First Roll is won");
    driver.stopObservingSteps();
    expect(firstRoll.shown.length === NO_TIPS, `its gems show no tip (${firstRoll.shown.map(showing => showing.tip).join(", ")})`);
    session.world.stop();
}

async function checkQueue(): Promise<void> {
    log("--- tips met together queue up and show one after the other");
    const session = await startCellsMarble(progressStore([], UNLOCKED_LEVELS)), {driver} = session;
    expect(await driver.titleLoaded(), "the title loads");
    expect(await startLevel(session, CLOCKWORK_LEVEL), "Clockwork starts");
    const watch = watchTips(session);
    expect(playClockwork(driver) && driver.won, "Clockwork is played to the goal");
    driver.stopObservingSteps();
    const shownTips = watch.shown.map(showing => showing.tip), queued = watch.shown.filter(showing => showing.queuedBehind.length > NO_TIPS);
    expect(watch.queuedWhileShowing && queued.length > NO_TIPS, `a tip met while another shows waits in the queue (${queued.map(showing => `${showing.tip} before ${showing.queuedBehind.join("+")}`).join("; ")})`);
    expect(queued.every(showing => showing.queuedBehind.every(waiting => shownTips.indexOf(waiting) > shownTips.indexOf(showing.tip) || !shownTips.includes(waiting))), "queued tips show after the one in front of them");
    expect(new Set(shownTips).size === shownTips.length, `each tip shows once (${shownTips.join(", ")})`);
    expect(watch.mostBanners === MOST_BANNERS, `one tip banner at a time (${watch.mostBanners})`);
    session.world.stop();
}

async function checkRestartAndShowAgain(store: MemorySaveDataStore): Promise<void> {
    log("--- seen tips survive a restart, and Show tips again brings them back");
    const session = await startCellsMarble(store), {driver} = session, config = driver.config;
    expect(await driver.titleLoaded(), "the restarted game opens on the title");
    expect(await startLevel(session, LANES_LEVEL), "Lanes starts again");
    const replay = watchTips(session);
    expect(playLanes(driver) && driver.won, "Lanes is played again");
    driver.stopObservingSteps();
    expect(replay.shown.length === NO_TIPS, `no tip shows again after a restart (${replay.shown.map(showing => showing.tip).join(", ")})`);

    loadMarbleLevel(session.world, FIRST_ROLL_LEVEL);
    await driver.levelLoaded();
    driver.press(Key.Escape);
    driver.settleMenu();
    while (driver.focusedButton()?.action !== MarbleMenuAction.OpenSettings) driver.press(Key.Down);
    driver.press(Key.Enter);
    driver.settleMenu();
    while (driver.focusedButton()?.action !== MarbleMenuAction.ShowTipsAgain) driver.press(Key.Down);
    driver.press(Key.Enter);
    driver.step(BANNER_DRAW_FRAMES);
    expect(session.screen().includes(config.settingsTexts.tipsResetText), "Show tips again says the tips will show again");
    expect((await savedTips(session, store)).length === NO_TIPS, "the saved tips are cleared");
    driver.press(Key.Escape);
    driver.settleMenu();
    driver.press(Key.Escape);
    driver.step();
    expect(!driver.state.paused, "the game resumes");
    const again = watchTips(session);
    expect(playFirstRoll(driver) && driver.won, "First Roll is played");
    driver.stopObservingSteps();
    expect(again.shown.map(showing => showing.tip).join() === MarbleTip.Gem, `the gem tip shows again (${again.shown.map(showing => showing.tip).join(", ")})`);
    session.world.stop();
}

function checkSaveFormat(): void {
    log("--- seen tips are an optional field of the same save version");
    const withoutTips = PROGRESS_DOCUMENT.write!(noProgress());
    delete (withoutTips as {seenTips?: unknown}).seenTips;
    const older = PROGRESS_DOCUMENT.read(withoutTips, PROGRESS_DOCUMENT.version);
    expect(older !== undefined && older.seenTips.size === NO_TIPS, "a save written before tips reads with no tips seen");
    const seen = {...noProgress(), seenTips: new Set<string>([MarbleTip.Ice, MarbleTip.Gem])};
    const reread = PROGRESS_DOCUMENT.read(PROGRESS_DOCUMENT.write!(seen), PROGRESS_DOCUMENT.version);
    expect(reread !== undefined && reread.seenTips.has(MarbleTip.Ice) && reread.seenTips.has(MarbleTip.Gem) && reread.seenTips.size === seen.seenTips.size, "seen tips round-trip through the save");
}

async function main(): Promise<void> {
    checkSaveFormat();
    const store = progressStore([], UNLOCKED_LEVELS);
    await checkFirstEncounters(store);
    await checkQueue();
    await checkRestartAndShowAgain(store);
    finishMarbleTest("marble tips");
}

void main();
