import {App} from "../../../src/engine/core";
import type {DebugWorld} from "../../../src/engine/core";
import {Key} from "../../../src/engine/input";
import type {MemorySaveDataStore, SaveData} from "../../../src/engine/saveData";
import {formatHudText} from "../../../src/engine/ui";
import {consoleOverride} from "../../../src/engine/debugging";
import {originalConsole} from "../../../src/engine/debugging/originalConsole";
import {MemoryTerminal} from "../../../src/engine/testing/memoryPlatform";
import {AnsiCellPresenter} from "../../../src/hosts/terminal";
import {startCellsDemo, TANKS_PROJECT} from "../../support/demoProjects";
import {TerminalScreen} from "../../support/terminalScreen";
import {projectPlatform, TanksDriver} from "../../support/tanks/tanksDriver";
import {insertSaveData, storeOf, TIPS_SEEN} from "../../support/tanks/tanksSaves";
import type {SavedDocument} from "../../support/tanks/tanksSaves";
import {TanksPhase, TanksRunOptions} from "../../../demo/tanks/generated/config";
import {TanksMenuAction} from "../../../demo/tanks/scripts/ui/menu/menuComponents";
import {resetTanksProgress} from "../../../demo/tanks/scripts/progress/progressLoading";
import {CAMPAIGN_DOCUMENT, COOP_HIGH_SCORES_DOCUMENT, COOP_SURVIVAL_HIGH_SCORES_DOCUMENT, HIGH_SCORES_DOCUMENT, RUN_OPTIONS_DOCUMENT, SETTINGS_DOCUMENT, SURVIVAL_HIGH_SCORES_DOCUMENT, UNLOCKS_DOCUMENT} from "../../../demo/tanks/scripts/progress/saveDocuments";

const TERMINAL_SIZE = {columns: 80, rows: 24};
const TITLE_FRAMES = 30;
const SETTLE_FRAMES = 5;
const MAX_START_FRAMES = 120;
const EASY = "EASY";
const NORMAL = "NORMAL";
const HARD = "HARD";
const VETERAN = "VETERAN";
const ONE_RUN = {[NORMAL]: [{score: 900, stage: 1, kills: 3, date: "2026-12-01"}]};
const ALL_UNLOCKED: SavedDocument = [UNLOCKS_DOCUMENT, {difficulties: [HARD, VETERAN]}];

const OLDER_SAVES: readonly (readonly [string, readonly SavedDocument[]])[] = [
    ["seen tips", [TIPS_SEEN]],
    ["an unlock", [[UNLOCKS_DOCUMENT, {difficulties: [HARD]}]]],
    ["campaign progress", [[CAMPAIGN_DOCUMENT, {[NORMAL]: {reachedStages: 2}}]]],
    ["a solo record", [[HIGH_SCORES_DOCUMENT, ONE_RUN]]],
    ["a co-op record", [[COOP_HIGH_SCORES_DOCUMENT, ONE_RUN]]],
    ["a survival record", [[SURVIVAL_HIGH_SCORES_DOCUMENT, ONE_RUN]]],
    ["a co-op survival record", [[COOP_SURVIVAL_HIGH_SCORES_DOCUMENT, ONE_RUN]]],
    ["an unknown saved difficulty", [[RUN_OPTIONS_DOCUMENT, {difficulty: "MEDIUM"}]]],
    ["a saved HARD that is locked", [TIPS_SEEN, [RUN_OPTIONS_DOCUMENT, {difficulty: HARD}]]],
];

function log(message: string): void {
    process.stdout.write(message + "\n");
}

let failures = 0;
function expect(condition: boolean, label: string): void {
    if (condition) log(`ok   ${label}`);
    else {
        failures++;
        log(`FAIL ${label}`);
    }
}

const errors: string[] = [];
const recorder: Console = Object.create(originalConsole);
recorder.error = (...data: unknown[]) => errors.push(data.map(String).join(" "));
consoleOverride.addConsoleEventListener(recorder);

class DifficultyGame {
    public constructor(public readonly world: DebugWorld, public readonly driver: TanksDriver, private readonly saveData: SaveData) {}

    public chosen(): string {
        return this.driver.config.difficulties[this.world.resources.get(TanksRunOptions).difficulty].name;
    }

    public starts(difficulty: string): boolean {
        return this.chosen() === difficulty && this.driver.screenText().includes(formatHudText(this.driver.config.hud.title.difficultyFormat, {difficulty}));
    }

    public async play(): Promise<string> {
        const onPlay = this.driver.focusedAction() === TanksMenuAction.Play;
        this.driver.tap(Key.Enter);
        const playing = await this.driver.runUntil(() => this.driver.state.phase === TanksPhase.Playing, MAX_START_FRAMES);
        return onPlay && playing ? this.driver.config.difficulties[this.driver.state.difficulty].name : "no run";
    }

    public async close(): Promise<void> {
        await this.saveData.flush();
        this.world.stop();
    }
}

async function startGame(store: MemorySaveDataStore): Promise<DifficultyGame> {
    const terminal = new MemoryTerminal(TERMINAL_SIZE), world = new App({platform: projectPlatform()}).createDebugWorld();
    const saveData = await insertSaveData(world, store);
    await startCellsDemo(world, new AnsiCellPresenter(terminal), TANKS_PROJECT);
    const driver = new TanksDriver(world, terminal, new TerminalScreen(TERMINAL_SIZE.columns, TERMINAL_SIZE.rows));
    await driver.step(TITLE_FRAMES);
    return new DifficultyGame(world, driver, saveData);
}

async function expectStart(store: MemorySaveDataStore, difficulty: string, label: string): Promise<void> {
    const game = await startGame(store);
    expect(game.starts(difficulty), `${label} (${game.chosen()})`);
    await game.close();
}

async function checkNewPlayer(): Promise<void> {
    log("--- a new player starts on EASY and stays there after pressing PLAY");
    const store = storeOf(), game = await startGame(store);
    expect(game.starts(EASY) && !store.texts.has(RUN_OPTIONS_DOCUMENT.key), "an empty save starts on EASY and saves no choice yet");
    expect(await game.play() === EASY, "PLAY starts the run on EASY");
    await game.close();
    expect(store.texts.get(RUN_OPTIONS_DOCUMENT.key)?.includes(EASY) === true && store.texts.has(CAMPAIGN_DOCUMENT.key), "the choice is saved beside the campaign progress");
    await expectStart(store, EASY, "after a relaunch the title is still on EASY");
    await expectStart(storeOf([SETTINGS_DOCUMENT, {}]), EASY, "a player who only opened the settings is still new");
}

async function checkOlderSaves(): Promise<void> {
    log("--- saves without a usable difficulty were played on NORMAL and stay there");
    for (const [name, documents] of OLDER_SAVES) await expectStart(storeOf(...documents), NORMAL, `a save with ${name} starts on NORMAL`);
    const store = storeOf(TIPS_SEEN), game = await startGame(store);
    expect(await game.play() === NORMAL, "PLAY starts the run on NORMAL");
    await game.close();
    expect(store.texts.get(RUN_OPTIONS_DOCUMENT.key)?.includes(NORMAL) === true, "and saves NORMAL as the choice");
}

async function checkSavedChoices(): Promise<void> {
    log("--- a saved choice is kept");
    for (const difficulty of [EASY, NORMAL, HARD, VETERAN]) {
        await expectStart(storeOf(TIPS_SEEN, ALL_UNLOCKED, [RUN_OPTIONS_DOCUMENT, {difficulty}]), difficulty, `a saved ${difficulty} loads`);
    }
}

async function checkReset(): Promise<void> {
    log("--- a progress reset makes the player new again");
    for (const difficulty of [NORMAL, HARD]) {
        const store = storeOf(TIPS_SEEN, ALL_UNLOCKED, [RUN_OPTIONS_DOCUMENT, {difficulty}]), game = await startGame(store);
        resetTanksProgress(game.world);
        await game.driver.step(SETTLE_FRAMES);
        expect(game.starts(EASY), `a reset on ${difficulty} goes to EASY at once`);
        await game.close();
        await expectStart(store, EASY, "and the next launch is on EASY too");
    }
}

async function main(): Promise<void> {
    await checkNewPlayer();
    await checkOlderSaves();
    await checkSavedChoices();
    await checkReset();
    expect(errors.length === 0, `no errors logged${errors.length > 0 ? ": " + errors.join(" | ") : ""}`);
    consoleOverride.removeConsoleEventListener(recorder);
    if (failures > 0) {
        console.error(`${failures} tanks starting difficulty integration failures`);
        process.exit(1);
    }
    log("tanks starting difficulty integration test OK");
    process.exit(0);
}

void main();
