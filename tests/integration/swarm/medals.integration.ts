import {App, commandBufferOf, EntityQuery} from "../../../src/engine/core";
import type {DebugWorld} from "../../../src/engine/core";
import {Key} from "../../../src/engine/input";
import {MemorySaveDataStore, SaveData, saveDocumentText} from "../../../src/engine/saveData";
import {MemoryTerminal} from "../../../src/engine/testing/memoryPlatform";
import {AnsiCellPresenter} from "../../../src/hosts/terminal";
import {Boss} from "../../../demo/swarm/scripts/bosses/bossComponents";
import {Enemy} from "../../../demo/swarm/scripts/enemies/enemyComponents";
import {BossKind, SwarmConfig, SwarmPhase, SwarmRunOptions} from "../../../demo/swarm/generated/resources";
import {resetSwarmProgress} from "../../../demo/swarm/scripts/progress/progressLoading";
import {swarmProgressOf} from "../../../demo/swarm/scripts/progress/progress";
import type {SwarmProgress} from "../../../demo/swarm/scripts/progress/progress";
import {STATS_DOCUMENT, UNLOCKS_DOCUMENT} from "../../../demo/swarm/scripts/progress/saveDocuments";
import {SwarmPauseAction} from "../../../demo/swarm/scripts/ui/pause/pauseComponents";
import {TerminalScreen} from "../../support/terminalScreen";
import {startCellsDemo, SWARM_PROJECT} from "../../support/demoProjects";
import {expect, finishSwarmTest, log} from "../../support/swarm/report";
import {projectPlatform, SwarmDriver} from "../../support/swarm/driver";
import {markSwarmTipsSeen} from "../../support/swarm/progress";
import {choosePauseAction, openPauseMenu} from "../../support/swarm/pauseChecks";
import {chooseTitleDifficulty, quitToTitle, startRunFromTitle} from "../../support/swarm/titleChecks";
import {EASY_DIFFICULTY, FRAME_MS, HELD_INTERMISSION_MS, NO_HIT_POINTS, RESTART_FRAMES, SETTLE_FRAMES} from "../../support/swarm/testConstants";

const SMALL_TERMINAL_SIZE = {columns: 80, rows: 24};
const SAVE_VERSION = 1;
const EARLY_WAVE = 3;
const BULWARK_WAVE = 5;
const BOMBLESS_WAVE = 10;
const JUGGERNAUT_WAVE = 10;
const LATE_WAVE = 12;
const RUN_KILLS = 40;
const RUN_COMBO = 30;
const RUN_SCORE = 500;
const EARLY_COMBO = 50;
const NEARLY_ENOUGH_KILLS = 24999;
const INTERCEPTOR = "INTERCEPTOR";
const BULWARK = "BULWARK";
const STRIKER = "STRIKER";
const NORMAL_DIFFICULTY = 0;
const BULWARK_MODEL = 1;
const STRIKER_MODEL = 2;
const MAX_BOSS_FRAMES = 300;
const BANNER_MARGIN_FRAMES = 30;

interface MedalRun {
    readonly world: DebugWorld;
    readonly driver: SwarmDriver;
    readonly screen: TerminalScreen;
    readonly store: MemorySaveDataStore;
    readonly progress: SwarmProgress;
    readonly writes: string[];
}

class CountingStore extends MemorySaveDataStore {
    public readonly writes: string[] = [];

    public override write(key: string, text: string): Promise<void> {
        this.writes.push(key);
        return super.write(key, text);
    }
}

async function startMedalRun(texts: readonly (readonly [string, string])[] = []): Promise<MedalRun> {
    const terminal = new MemoryTerminal(SMALL_TERMINAL_SIZE), screen = new TerminalScreen(SMALL_TERMINAL_SIZE.columns, SMALL_TERMINAL_SIZE.rows);
    const world = new App({platform: projectPlatform()}).createDebugWorld(), store = new CountingStore(texts);
    world.resources.insert(await SaveData.open(store));
    await startCellsDemo(world, new AnsiCellPresenter(terminal), SWARM_PROJECT);
    markSwarmTipsSeen(world);
    const driver = new SwarmDriver(world, () => {
        screen.write(terminal.text());
        terminal.clear();
    });
    driver.step(SETTLE_FRAMES);
    return {world, driver, screen, store, progress: swarmProgressOf(world), writes: store.writes};
}

async function startPlaying({driver}: MedalRun): Promise<void> {
    await startRunFromTitle(driver);
    driver.state.intermissionRemainingMs = HELD_INTERMISSION_MS;
    driver.step();
}

function endRun({driver}: MedalRun): void {
    driver.state.score = RUN_SCORE;
    driver.state.phase = SwarmPhase.GameOver;
    driver.step(SETTLE_FRAMES);
}

function hasMedal(run: MedalRun, name: string): boolean {
    return run.progress.unlocks.medals.has(name);
}

function enterWave({driver}: MedalRun, wave: number): void {
    driver.state.wave = wave;
    driver.state.intermissionRemainingMs = HELD_INTERMISSION_MS;
    driver.step();
}

function defeatBoss({world, driver}: MedalRun, wave: number, kind: BossKind): boolean {
    const bosses = new EntityQuery(world, [Boss, Enemy]), buffer = commandBufferOf(world), state = driver.state;
    state.wave = wave;
    state.intermissionRemainingMs = FRAME_MS;
    for (let frame = 0; frame < MAX_BOSS_FRAMES && !bosses.hasEntity(); frame++) driver.step();
    driver.step(SETTLE_FRAMES);
    let arrived = false;
    bosses.stream({read: {boss: Boss}, write: {enemy: Enemy}}, {includeEntity: true}).forEach(({entity, boss, enemy}) => {
        arrived ||= boss.kind === kind;
        enemy.hitPoints = NO_HIT_POINTS;
        buffer.destroyEntity(entity);
    });
    driver.step(SETTLE_FRAMES);
    bosses.dispose();
    return arrived;
}

async function checkRunsRecordedOnce(): Promise<void> {
    log("--- lifetime stats count every run once");
    const run = await startMedalRun(), {world, driver, progress, store, writes} = run, state = driver.state;
    const statsWrites = () => writes.filter(key => key === STATS_DOCUMENT.key).length;
    expect(progress.stats.runs === 0 && progress.stats.kills === 0, "without a save the stats start empty");
    await startPlaying(run);
    state.kills = RUN_KILLS;
    state.bestCombo = RUN_COMBO;
    enterWave(run, EARLY_WAVE);
    driver.step(SETTLE_FRAMES);
    await world.resources.get(SaveData).flush();
    expect(statsWrites() === 0 && progress.stats.runs === 0, "nothing is counted or written while the run goes on");
    endRun(run);
    driver.step(SETTLE_FRAMES);
    await world.resources.get(SaveData).flush();
    const stats = progress.stats;
    expect(stats.runs === 1 && stats.kills === RUN_KILLS && stats.bestWave === EARLY_WAVE && stats.bestCombo === RUN_COMBO && stats.playTimeMs > 0 && statsWrites() === 1,
        `game over records the run once and writes it once (${stats.runs} runs, ${stats.kills} kills, wave ${stats.bestWave}, combo ${stats.bestCombo}, ${stats.playTimeMs} ms, ${statsWrites()} writes)`);
    driver.tap(Key.R);
    driver.step(RESTART_FRAMES);
    expect(state.phase === SwarmPhase.Playing && progress.stats.runs === 1, "restarting after game over does not count the finished run again");

    state.kills = RUN_KILLS;
    driver.step();
    openPauseMenu(driver);
    choosePauseAction(world, driver, SwarmPauseAction.Restart);
    driver.step(SETTLE_FRAMES);
    expect(state.phase === SwarmPhase.Playing && state.kills === 0 && progress.stats.runs === 2 && progress.stats.kills === RUN_KILLS * 2,
        `RESTART RUN counts the abandoned run (${progress.stats.runs} runs, ${progress.stats.kills} kills)`);
    state.kills = RUN_KILLS;
    driver.step();
    expect(await quitToTitle(world, driver) && progress.stats.runs === 3 && progress.stats.kills === RUN_KILLS * 3,
        `QUIT TO TITLE counts the abandoned run too (${progress.stats.runs} runs, ${progress.stats.kills} kills)`);
    await world.resources.get(SaveData).flush();
    expect(statsWrites() === 3, `three runs make three writes (${statsWrites()})`);
    world.stop();

    const again = await startMedalRun([...store.texts]);
    expect(again.progress.stats.runs === 3 && again.progress.stats.kills === RUN_KILLS * 3 && again.progress.stats.bestWaveByShip.get(INTERCEPTOR) === EARLY_WAVE, "the next session loads the same stats");
    resetSwarmProgress(again.world);
    await again.world.resources.get(SaveData).flush();
    expect(again.progress.stats.runs === 0 && again.progress.unlocks.medals.size === 0 && !again.store.texts.has(STATS_DOCUMENT.key) && !again.store.texts.has(UNLOCKS_DOCUMENT.key),
        "resetting progress clears the stats and medals in memory and in the save");
    again.world.stop();
}

async function checkMedals(): Promise<void> {
    log("--- medals are earned, announced one by one and kept");
    const run = await startMedalRun([
        [UNLOCKS_DOCUMENT.key, saveDocumentText(SAVE_VERSION, {ships: [BULWARK], difficulties: []})],
        [STATS_DOCUMENT.key, saveDocumentText(SAVE_VERSION, {runs: 9, kills: NEARLY_ENOUGH_KILLS, bestWave: LATE_WAVE, bestCombo: 0, playTimeMs: 0, bossesDefeated: {}, bestWaveByShip: {[INTERCEPTOR]: LATE_WAVE, [BULWARK]: LATE_WAVE}})],
    ]);
    const {world, driver, screen, progress} = run, state = driver.state, config = world.resources.get(SwarmConfig);
    expect(progress.unlocks.ships.has(BULWARK) && progress.unlocks.medals.size === 0, "an unlock save written before there were medals keeps its ships and has no medals");
    await startPlaying(run);
    enterWave(run, EARLY_WAVE);
    expect(!hasMedal(run, "UNTOUCHED"), `reaching wave ${EARLY_WAVE} without a hit is not enough for UNTOUCHED`);
    driver.ship().hitsTaken++;
    driver.step();
    enterWave(run, EARLY_WAVE + 1);
    expect(!hasMedal(run, "UNTOUCHED"), "clearing a wave after losing a life in it does not earn UNTOUCHED");
    state.bestCombo = EARLY_COMBO;
    state.kills = 1;
    enterWave(run, BULWARK_WAVE);
    const together = ["ON A ROLL", "UNTOUCHED", "HOLDING THE LINE", "EXTERMINATOR"];
    expect(together.every(name => hasMedal(run, name)) && progress.unlocks.medals.size === together.length, `one frame earns ${[...progress.unlocks.medals].join(", ")}`);
    const shown: string[] = [], shownFrames = Math.ceil(config.hud.unlockBanner.shownMs / FRAME_MS) + BANNER_MARGIN_FRAMES;
    for (let frame = 0; frame < shownFrames * together.length; frame++) {
        driver.step();
        const name = together.find(medal => screen.text().includes(`MEDAL EARNED   ${medal}`));
        if (name !== undefined && shown[shown.length - 1] !== name) shown.push(name);
    }
    expect(shown.length === together.length && together.every(name => shown.includes(name)), `each gets its own banner in turn (${shown.join(", ")})`);

    driver.ship().bombsDropped++;
    driver.step();
    enterWave(run, BOMBLESS_WAVE);
    driver.ship().bombsDropped++;
    driver.step();
    enterWave(run, BOMBLESS_WAVE + 1);
    expect(!hasMedal(run, "COLD TRIGGER"), `a bomb in wave ${BOMBLESS_WAVE} keeps COLD TRIGGER away`);
    expect(!hasMedal(run, "FULL HANGAR"), `FULL HANGAR waits for the ${STRIKER}`);
    enterWave(run, LATE_WAVE);
    expect(hasMedal(run, "COLD TRIGGER"), "the next wave cleared without one earns it");
    expect(defeatBoss(run, JUGGERNAUT_WAVE, BossKind.Juggernaut) && hasMedal(run, "WRECKING CREW") && progress.unlocks.ships.has(STRIKER) && !hasMedal(run, "QUEEN SLAYER"),
        `defeating the Juggernaut earns WRECKING CREW beside the ${STRIKER} unlock, and no other boss medal`);
    expect(progress.notices.some(notice => notice.name === "WRECKING CREW"), "the medal waits behind the ship for its own banner");
    endRun(run);
    expect(progress.stats.bossesDefeated.get(BossKind.Juggernaut) === 1 && progress.stats.bossesDefeated.size === 1, "the run adds one Juggernaut to the defeated bosses");
    await world.resources.get(SaveData).flush();
    const earned = progress.unlocks.medals.size;
    world.stop();

    const again = await startMedalRun([...run.store.texts]);
    expect(again.progress.unlocks.medals.size === earned && earned > together.length, `the ${earned} medals load in the next session`);
    again.driver.tap(Key.A);
    again.driver.step(SETTLE_FRAMES);
    await startPlaying(again);
    expect(again.driver.ship().model === STRIKER_MODEL && again.progress.notices.length === 0 && !again.screen.text().includes("MEDAL EARNED"), "medals already earned are not announced again");
    enterWave(again, JUGGERNAUT_WAVE);
    expect(hasMedal(again, "FULL HANGAR"), `taking the ${STRIKER} to wave ${JUGGERNAUT_WAVE} after the other ships earns FULL HANGAR`);
    again.world.stop();
}

async function checkEasyRun(): Promise<void> {
    log("--- EASY counts for the lifetime stats and EXTERMINATOR, and for no other medal");
    const run = await startMedalRun([
        [UNLOCKS_DOCUMENT.key, saveDocumentText(SAVE_VERSION, {ships: [BULWARK, STRIKER], difficulties: []})],
        [STATS_DOCUMENT.key, saveDocumentText(SAVE_VERSION, {runs: 9, kills: NEARLY_ENOUGH_KILLS, bestWave: BOMBLESS_WAVE, bestCombo: 0, playTimeMs: 0, bossesDefeated: {}, bestWaveByShip: {[INTERCEPTOR]: LATE_WAVE, [BULWARK]: LATE_WAVE}})],
    ]);
    const {world, driver, progress} = run, state = driver.state, stats = progress.stats;
    driver.tap(Key.A);
    driver.step(SETTLE_FRAMES);
    chooseTitleDifficulty(world, driver, EASY_DIFFICULTY);
    await startPlaying(run);
    expect(state.difficulty === EASY_DIFFICULTY && driver.ship().model === STRIKER_MODEL, `the ${STRIKER} flies on EASY`);
    state.bestCombo = EARLY_COMBO;
    enterWave(run, BULWARK_WAVE);
    enterWave(run, BOMBLESS_WAVE);
    enterWave(run, LATE_WAVE);
    expect(defeatBoss(run, JUGGERNAUT_WAVE, BossKind.Juggernaut), "the Juggernaut falls");
    enterWave(run, LATE_WAVE);
    expect(progress.unlocks.medals.size === 0, `a combo, waves cleared unhurt and without bombs, a boss and wave ${LATE_WAVE} with the last ship earn no medal (${[...progress.unlocks.medals].join(", ") || "none"})`);
    state.kills = RUN_KILLS;
    driver.step();
    expect(hasMedal(run, "EXTERMINATOR") && progress.unlocks.medals.size === 1, "enemies over all runs still earn EXTERMINATOR");
    endRun(run);
    expect(stats.runs === 10 && stats.kills === NEARLY_ENOUGH_KILLS + RUN_KILLS && stats.bestWave === LATE_WAVE && stats.bestCombo === EARLY_COMBO && stats.playTimeMs > 0 && stats.bossesDefeated.get(BossKind.Juggernaut) === 1,
        `the lifetime stats count the run (${stats.runs} runs, ${stats.kills} kills, wave ${stats.bestWave}, combo ${stats.bestCombo})`);
    expect(!stats.bestWaveByShip.has(STRIKER), `but no best wave for the ${STRIKER}`);

    driver.tap(Key.R);
    driver.step(RESTART_FRAMES);
    expect(await quitToTitle(world, driver), "back on the title");
    chooseTitleDifficulty(world, driver, NORMAL_DIFFICULTY);
    await startPlaying(run);
    expect(state.difficulty === NORMAL_DIFFICULTY && !hasMedal(run, "FULL HANGAR") && progress.unlocks.medals.size === 1, "the next NORMAL run does not earn FULL HANGAR from the EASY waves");
    enterWave(run, JUGGERNAUT_WAVE);
    expect(hasMedal(run, "FULL HANGAR"), `reaching wave ${JUGGERNAUT_WAVE} on NORMAL does`);
    world.stop();
}

async function checkCustomRun(): Promise<void> {
    log("--- a custom run records no stats and earns no medals");
    const run = await startMedalRun(), {world, driver, progress, store} = run, state = driver.state;
    world.resources.get(SwarmConfig).ship.startLives++;
    await startPlaying(run);
    state.bestCombo = EARLY_COMBO;
    state.kills = RUN_KILLS;
    enterWave(run, BULWARK_WAVE);
    enterWave(run, LATE_WAVE);
    expect(state.customRun && progress.unlocks.medals.size === 0 && progress.notices.length === 0, "it earns no medal");
    endRun(run);
    await world.resources.get(SaveData).flush();
    expect(progress.stats.runs === 0 && progress.stats.kills === 0 && !store.texts.has(STATS_DOCUMENT.key), "and leaves the stats untouched");
    world.stop();
}

async function checkInvalidSave(): Promise<void> {
    log("--- an invalid stats save reads as empty");
    const run = await startMedalRun([[STATS_DOCUMENT.key, saveDocumentText(SAVE_VERSION, {runs: -1, kills: "many"})]]);
    expect(run.progress.stats.runs === 0 && run.progress.stats.bossesDefeated.size === 0, "a document that does not fit starts the stats empty");
    await startPlaying(run);
    run.world.resources.get(SwarmRunOptions).ship = BULWARK_MODEL;
    endRun(run);
    expect(run.progress.stats.runs === 1 && run.progress.stats.bestWaveByShip.get(INTERCEPTOR) === 1, "and the next run counts from there, for the ship that flew it");
    run.world.stop();
}

async function main(): Promise<void> {
    await checkRunsRecordedOnce();
    await checkMedals();
    await checkEasyRun();
    await checkCustomRun();
    await checkInvalidSave();
    finishSwarmTest("swarm medals");
}

void main();
