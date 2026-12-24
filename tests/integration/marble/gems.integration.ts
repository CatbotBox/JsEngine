import {Key} from "../../../src/engine/input";
import {MemorySaveDataStore} from "../../../src/engine/saveData";
import {formatHudText} from "../../../src/engine/ui";
import {PROGRESS_DOCUMENT} from "../../../demo/marble/scripts/saveDocument";
import {HUD_SETTLE_FRAMES} from "../../support/marble/driver";
import type {MarbleDriver} from "../../support/marble/driver";
import {gemCount, sparkleCount, sparklesIn} from "../../support/marble/effects";
import {
    collectGemAt,
    playBumperAlley,
    playBumperAlleyForGems,
    playFirstRoll,
    playFirstRollForGems,
    playGrandTour,
    playGrandTourForGems,
} from "../../support/marble/levelRoutes";
import {playSwitchback, playSwitchbackForGems, playWindmills, playWindmillsForGems} from "../../support/marble/world2Routes";
import type {Waypoint} from "../../support/marble/driver";
import {expect, finishMarbleTest, log} from "../../support/marble/report";
import {progressStore, startCellsMarble} from "../../support/marble/session";
import type {MarbleSession} from "../../support/marble/session";

const FIRST_LEVEL = 0;
const BUMPER_ALLEY_LEVEL = 5;
const GRAND_TOUR_LEVEL = 7;
const SWITCHBACK_LEVEL = 8;
const WINDMILLS_LEVEL = 10;
const NO_GEMS = 0;
const ONE_GEM = 1;
const ONE_FALL = 1;
const ONE_PLAY = 1;
const LINE_BREAK = "\n";
const UNLOCKED_LEVELS: readonly string[] = ["lanes", "labyrinth", "ferries", "summit", "bumper-alley", "slipstream", "grand-tour", "switchback", "thin-ice", "windmills", "clockwork"];
const FIRST_ROLL_CORNER_GEM: Waypoint = [4.7, -4.8];
const FIRST_ROLL_TO_CORNER: readonly Waypoint[] = [[4.2, -4.0]];
const GEM_SOUND = "gem.wav";

interface GemLevel {
    readonly levelIndex: number;
    readonly playForGems: (driver: MarbleDriver) => boolean;
    readonly playWithoutGems: (driver: MarbleDriver) => boolean;
}

const GEM_LEVELS: readonly GemLevel[] = [
    {levelIndex: FIRST_LEVEL, playForGems: playFirstRollForGems, playWithoutGems: playFirstRoll},
    {levelIndex: BUMPER_ALLEY_LEVEL, playForGems: playBumperAlleyForGems, playWithoutGems: playBumperAlley},
    {levelIndex: GRAND_TOUR_LEVEL, playForGems: playGrandTourForGems, playWithoutGems: playGrandTour},
    {levelIndex: SWITCHBACK_LEVEL, playForGems: playSwitchbackForGems, playWithoutGems: playSwitchback},
    {levelIndex: WINDMILLS_LEVEL, playForGems: playWindmillsForGems, playWithoutGems: playWindmills},
];

interface SavedLevel {
    readonly mostGems: number;
}

async function savedMostGems(session: MarbleSession, store: MemorySaveDataStore, levelId: string): Promise<number | undefined> {
    await session.saveData.flush();
    const text = store.texts.get(PROGRESS_DOCUMENT.key);
    if (text === undefined) return undefined;
    return (JSON.parse(text) as {data: {levels: Record<string, SavedLevel>}}).data.levels[levelId]?.mostGems;
}

function statusLineOf(text: string): string {
    return text.split(LINE_BREAK)[FIRST_LEVEL] ?? "";
}

function gemsTextOf(template: string, gems: number, total: number): string {
    return formatHudText(template, {gems, total});
}

async function checkGemRun(level: GemLevel): Promise<void> {
    const store = progressStore([], UNLOCKED_LEVELS);
    const session = await startCellsMarble(store), driver = session.driver, config = driver.config;
    const {id, name, gemCount: total} = config.levels[level.levelIndex];
    log(`--- ${name}: every gem on one run, then a run without gems keeps the record`);
    expect(await driver.startLevelFromTitle(level.levelIndex), `${name} starts from the title`);
    driver.step(HUD_SETTLE_FRAMES);
    expect(statusLineOf(session.screen()).includes(`Gems 0/${total}`), `the status line counts no gems yet ("${statusLineOf(session.screen()).trim()}")`);
    expect(gemCount(session.world) === total, `${name} holds ${total} gems`);
    const allGems = level.playForGems(driver);
    expect(allGems && driver.won && driver.state.gems === total, `the gem route collects all ${total} gems and reaches the goal (${driver.state.gems})`);
    expect(statusLineOf(session.screen()).includes(`Gems ${total}/${total}`), `the status line counts every gem ("${statusLineOf(session.screen()).trim()}")`);
    expect(session.hostCommands.playsOf(GEM_SOUND).length === total, `every pickup chimes (${session.hostCommands.playsOf(GEM_SOUND).length})`);
    driver.release();
    driver.awaitResults();
    expect(session.screen().includes(gemsTextOf(config.results.allGemsText, total, total)), "the results say all gems were found");
    expect(await savedMostGems(session, store, id) === total, `the save records ${total} gems for ${name}`);

    driver.press(Key.R);
    expect(await driver.levelLoaded(), "R on the results retries the level");
    expect(driver.state.gems === NO_GEMS && gemCount(session.world) === total, `a retry puts every gem back and the count to zero (${gemCount(session.world)} gems)`);
    driver.step(HUD_SETTLE_FRAMES);
    expect(statusLineOf(session.screen()).includes(`Gems 0/${total}`), "the status line counts from zero again");
    expect(level.playWithoutGems(driver) && driver.won && driver.state.gems === NO_GEMS, "the plain route wins without gems");
    driver.release();
    driver.awaitResults();
    const results = session.screen();
    expect(results.includes(gemsTextOf(config.results.gemsText, NO_GEMS, total)) && !results.includes(gemsTextOf(config.results.allGemsText, total, total)), "the results show no gems this run");
    expect(await savedMostGems(session, store, id) === total, "a run with fewer gems keeps the saved gem record");
    session.world.stop();
}

async function checkFallsKeepGems(): Promise<void> {
    log("--- a fall keeps the gems collected so far, the pickup sparkles");
    const session = await startCellsMarble(new MemorySaveDataStore()), driver = session.driver, total = driver.config.levels[FIRST_LEVEL].gemCount;
    expect(await driver.startLevelFromTitle(FIRST_LEVEL), "the first level starts");
    expect(driver.follow(FIRST_ROLL_TO_CORNER) && collectGemAt(driver, FIRST_ROLL_CORNER_GEM) && driver.state.gems === ONE_GEM, "the bot picks up the corner gem");
    expect(sparkleCount(session.world) === sparklesIn(driver.config.gems.burst), `the pickup bursts into ${sparklesIn(driver.config.gems.burst)} sparkles (${sparkleCount(session.world)})`);
    expect(session.hostCommands.playsOf(GEM_SOUND).length === ONE_PLAY, "the pickup chimes once");
    driver.step();
    expect(gemCount(session.world) === total - ONE_GEM, `the collected gem leaves the board (${gemCount(session.world)} left)`);
    driver.release();
    driver.dropMarble();
    expect(driver.stepUntil(() => driver.state.falls === ONE_FALL), "dropping the marble counts a fall");
    expect(driver.state.gems === ONE_GEM && gemCount(session.world) === total - ONE_GEM, `the fall keeps the collected gem (${driver.state.gems})`);
    expect(statusLineOf(session.screen()).includes(`Falls ${ONE_FALL}   Gems ${ONE_GEM}/${total}`), "the status line shows the fall and the kept gem");
    session.world.stop();
}

async function main(): Promise<void> {
    for (const level of GEM_LEVELS) await checkGemRun(level);
    await checkFallsKeepGems();
    finishMarbleTest("marble gems");
}

void main();
