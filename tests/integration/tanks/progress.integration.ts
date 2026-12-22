import {App, createSystems, EntityQuery, NetworkRoles} from "../../../src/engine/core";
import type {DebugWorld, World} from "../../../src/engine/core";
import {GamepadButton, Key} from "../../../src/engine/input";
import {NETWORK_SYSTEMS, NetworkClient, NetworkClientState, networkLinkSettingsOf, NetworkServer} from "../../../src/engine/network";
import type {SchemaEntry} from "../../../src/engine/scene";
import {MemorySaveDataStore, SaveData, saveDocumentText} from "../../../src/engine/saveData";
import type {SaveDocument} from "../../../src/engine/saveData";
import {formatHudText} from "../../../src/engine/ui";
import {consoleOverride} from "../../../src/engine/debugging";
import {originalConsole} from "../../../src/engine/debugging/originalConsole";
import {MemoryNetwork, memoryNetworkUrl} from "../../../src/engine/testing/memoryNetwork";
import {MemoryTerminal} from "../../../src/engine/testing/memoryPlatform";
import {AnsiCellPresenter} from "../../../src/hosts/terminal";
import {backendTypeNames} from "../../../src/toolchain/generate/reachability";
import {startCellsDemo, TANKS_PROJECT} from "../../support/demoProjects";
import {pendingWorkSettled} from "../../support/demoFrameHashScripts";
import {TerminalScreen} from "../../support/terminalScreen";
import {projectPlatform, TanksDriver} from "../../support/tanks/tanksDriver";
import {TankSoundLog} from "../../support/tanks/tankSoundLog";
import {insertSaveData} from "../../support/tanks/tanksSaves";
import {ServerMode, TanksConfig, TanksPhase, TanksRunOptions} from "../../../demo/tanks/generated/config";
import type {DifficultyConfig} from "../../../demo/tanks/generated/config";
import {NO_PLAYER, Tank, TankRound} from "../../../demo/tanks/scripts/components";
import {TanksMenuAction} from "../../../demo/tanks/scripts/ui/menu/menuComponents";
import {TITLE_SCENE_FILE} from "../../../demo/tanks/scripts/flow/runPhases";
import {highScoreTableOf} from "../../../demo/tanks/scripts/progress/highScores";
import type {HighScoreEntry} from "../../../demo/tanks/scripts/progress/highScores";
import {TanksProgress} from "../../../demo/tanks/scripts/progress/progress";
import {CAMPAIGN_DOCUMENT, HIGH_SCORES_DOCUMENT, RUN_OPTIONS_DOCUMENT, TIPS_DOCUMENT, UNLOCKS_DOCUMENT} from "../../../demo/tanks/scripts/progress/saveDocuments";
import {STARS_PER_STAGE, stageStarsTextOf} from "../../../demo/tanks/scripts/progress/stageStars";

const FRAMES_PER_SECOND = 60;
const FRAME_MS = 1000 / FRAMES_PER_SECOND;
const TERMINAL_SIZE = {columns: 80, rows: 24};
const SETTLE_FRAMES = 5;
const MAX_SCENE_FRAMES = 2 * FRAMES_PER_SECOND;
const STAGE_CLEAR_FRAMES = 6 * FRAMES_PER_SECOND;
const PHASE_CHANGE_FRAMES = 10;
const TITLE_FRAMES = 30;
const MAX_MENU_PRESSES = 6;
const EXTRA_FRAMES = 2;
const EASY = 0;
const NORMAL = 1;
const HARD = 2;
const VETERAN = 3;
const FIRST_STAGE = 0;
const FIRST_STAGE_NUMBER = 1;
const FIRST_RANK = 1;
const FIRST_ENTRY = 0;
const PLAYER_KILLS = 2;
const BOT_KILLS_TO_END = 99;
const FULL_TABLE_TOP_SCORE = 20000;
const FULL_TABLE_SCORE_STEP = 1000;
const WORSE_SCORE = 500;
const BETTER_SCORE = 18500;
const BETTER_RANK_INDEX = 2;
const WIDEST_SCORE = 9999999;
const WIDEST_KILLS = 999;
const SEEDED_DATE = "2026-12-01";
const NO_PLAYS = 0;
const ONE_PLAY = 1;
const ONE_ROW = 1;
const NO_ENTRIES = 0;
const UNREADABLE_DOCUMENTS = 4;
const FUTURE_VERSION = 2;
const NETWORK_SEED = 20261211;
const ANY_FREE_PORT = 0;
const NETWORK_CONDITIONS = {oneWayLatencyMs: 20, jitterMs: 0, lossFraction: 0, retransmitDelayMs: 0};
const SERVER_HOST_SCHEMAS: readonly SchemaEntry[] = [{kind: "otherBackendTypes", names: backendTypeNames()}];
const MAX_ONLINE_TICKS = 10 * FRAMES_PER_SECOND;
const FIRST_PLAYER = 1;
const NEW_RECORD_SOUND = "newRecord.wav";
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const LINE_BREAK = "\n";
const PLACEHOLDER_START = "{";
const LAST_STAGE_NUMBER = 8;
const ALL_STARS = {cleared: true, underPar: true, fewDeaths: true};
const TABLE_SIZE = 10;
const LAST_ROW = TABLE_SIZE - 1;
const TOP_LEFT_CORNER = "╔";
const BOTTOM_LEFT_CORNER = "╚";
const RESET_QUESTION = "Erase all records, unlocks and stats?";
const RECORDS_HEADING = "R E C O R D S";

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
const warnings: string[] = [];
const recorder: Console = Object.create(originalConsole);
recorder.error = (...data: unknown[]) => errors.push(data.map(String).join(" "));
recorder.warn = (...data: unknown[]) => warnings.push(data.map(String).join(" "));
consoleOverride.addConsoleEventListener(recorder);

type SavedDocument = readonly [Pick<SaveDocument<unknown>, "key" | "version">, unknown];

function storeWith(documents: readonly SavedDocument[]): MemorySaveDataStore {
    return new MemorySaveDataStore(documents.map(([document, data]) => [document.key, saveDocumentText(document.version, data)]));
}

const TIPS_SEEN: SavedDocument = [TIPS_DOCUMENT, {seen: true}];

class ProgressGame {
    public readonly sounds = new TankSoundLog();

    public constructor(public readonly world: DebugWorld, public readonly driver: TanksDriver, public readonly store: MemorySaveDataStore, public readonly saveData: SaveData) {
        this.sounds.install(world);
    }

    public get config(): TanksConfig {
        return this.driver.config;
    }

    public get progress(): TanksProgress {
        return this.world.resources.get(TanksProgress);
    }

    public get options(): TanksRunOptions {
        return this.world.resources.get(TanksRunOptions);
    }

    public difficulty(index: number): DifficultyConfig {
        return this.config.difficulties[index];
    }

    public text(): string {
        return this.driver.screenText();
    }

    public rows(): string[] {
        return this.text().split(LINE_BREAK);
    }

    public rowWith(text: string): string {
        return this.rows().find(row => row.includes(text)) ?? "";
    }

    public async savedKeys(): Promise<Set<string>> {
        await this.saveData.flush();
        return new Set(this.store.texts.keys());
    }

    public async tap(key: Key): Promise<void> {
        this.driver.tap(key);
        await this.driver.step(EXTRA_FRAMES);
    }

    public async tapPad(button: GamepadButton): Promise<void> {
        this.driver.tapPad(button);
        await this.driver.step(EXTRA_FRAMES);
    }

    public async focus(action: TanksMenuAction, down: () => Promise<void>): Promise<boolean> {
        for (let press = 0; press < MAX_MENU_PRESSES && this.driver.focusedAction() !== action; press++) await down();
        return this.driver.focusedAction() === action;
    }

    public async onTitle(): Promise<boolean> {
        const back = await this.driver.runUntil(() => this.driver.state.phase === TanksPhase.Title && this.driver.activeScene() === TITLE_SCENE_FILE && this.driver.ownTank() === undefined, MAX_SCENE_FRAMES);
        await this.driver.step(SETTLE_FRAMES);
        return back;
    }

    public async startRun(): Promise<boolean> {
        await this.focus(TanksMenuAction.Play, () => this.tap(Key.Up));
        this.driver.tap(Key.Enter);
        const started = await this.driver.runUntil(() => this.driver.state.phase === TanksPhase.Playing && this.driver.state.stage === FIRST_STAGE, MAX_SCENE_FRAMES);
        await this.driver.step(SETTLE_FRAMES);
        return started;
    }

    public async endRunWithScore(score: number): Promise<boolean> {
        this.driver.state.score = score;
        this.driver.setBotKills(BOT_KILLS_TO_END);
        const over = await this.driver.runUntil(() => this.driver.state.phase === TanksPhase.GameOver && this.driver.menuShows(TanksMenuAction.Retry), PHASE_CHANGE_FRAMES);
        await this.driver.step(SETTLE_FRAMES);
        return over;
    }

    public async clearCampaign(): Promise<boolean> {
        const driver = this.driver, state = driver.state, last = this.config.stages.length - FIRST_STAGE_NUMBER;
        state.stage = last;
        await this.tap(Key.Escape);
        const restartFocused = await this.focus(TanksMenuAction.RestartStage, () => this.tap(Key.Down));
        driver.tap(Key.Enter);
        const onLastStage = await driver.runUntil(() => state.phase === TanksPhase.Playing && state.stage === last && driver.ownTank() !== undefined, MAX_SCENE_FRAMES);
        await driver.step(SETTLE_FRAMES);
        driver.setPlayerKills(this.config.stages[last].killsToWin);
        const won = await driver.runUntil(() => state.phase === TanksPhase.Victory && driver.menuShows(TanksMenuAction.Retry), STAGE_CLEAR_FRAMES);
        await driver.step(SETTLE_FRAMES);
        return restartFocused && onLastStage && won;
    }

    public async waitForChime(): Promise<number> {
        await this.driver.step(Math.ceil(this.config.records.newRecordSoundDelayMs / FRAME_MS) + SETTLE_FRAMES);
        return this.sounds.playsOf(NEW_RECORD_SOUND).length;
    }

    public newRecordText(rank: number, difficulty: number): string {
        return formatHudText(this.config.records.newRecordFormat, {rank, difficulty: this.difficulty(difficulty).name});
    }

    public newRecordMarker(): string {
        const format = this.config.records.newRecordFormat;
        return format.slice(FIRST_ENTRY, format.indexOf(PLACEHOLDER_START)).trim();
    }

    public difficultyRowText(difficulty: number): string {
        return formatHudText(this.config.hud.title.difficultyFormat, {difficulty: this.difficulty(difficulty).name});
    }

    public lockedText(difficulty: number): string {
        return formatHudText(this.config.hud.title.lockedFormat, {hint: this.difficulty(difficulty).unlock.hint});
    }

    public bestRunText(entry: HighScoreEntry): string {
        return formatHudText(this.config.hud.title.bestRunFormat, {score: entry.score, stage: entry.stage, stages: this.config.stages.length});
    }

    public async openRecords(down: () => Promise<void>, confirm: () => Promise<void>): Promise<boolean> {
        const focused = await this.focus(TanksMenuAction.Records, down);
        await confirm();
        await this.driver.step(SETTLE_FRAMES);
        return focused && this.text().includes(RECORDS_HEADING);
    }

    public stop(): void {
        this.world.stop();
    }
}

async function startGame(store: MemorySaveDataStore): Promise<ProgressGame> {
    const terminal = new MemoryTerminal(TERMINAL_SIZE), world = new App({platform: projectPlatform()}).createDebugWorld();
    const saveData = await insertSaveData(world, store);
    await startCellsDemo(world, new AnsiCellPresenter(terminal), TANKS_PROJECT);
    const game = new ProgressGame(world, new TanksDriver(world, terminal, new TerminalScreen(TERMINAL_SIZE.columns, TERMINAL_SIZE.rows)), store, saveData);
    await game.driver.step(TITLE_FRAMES);
    return game;
}

function fullTable(): HighScoreEntry[] {
    return Array.from({length: TABLE_SIZE}, (_, index) => ({score: FULL_TABLE_TOP_SCORE - index * FULL_TABLE_SCORE_STEP, stage: FIRST_STAGE_NUMBER, kills: index, date: SEEDED_DATE}));
}

async function checkRecordLandsAndPersists(): Promise<void> {
    log("--- a run's score lands in its table and shows on the title after a restart");
    const store = storeWith([TIPS_SEEN]);
    const first = await startGame(store);
    expect(first.text().includes(first.config.hud.title.recordsPlaceholder), `a fresh save shows "${first.config.hud.title.recordsPlaceholder}"`);
    expect(await first.startRun(), "PLAY starts a NORMAL run");
    first.driver.setPlayerKills(PLAYER_KILLS);
    await first.driver.step(SETTLE_FRAMES);
    const score = first.driver.state.score, kills = first.driver.state.kills;
    expect(await first.endRunWithScore(score), `the bots end the run on GAME OVER with ${score} points`);
    const table = highScoreTableOf(first.progress.highScores, first.difficulty(NORMAL).name), entry = table[FIRST_ENTRY];
    expect(table.length === ONE_ROW && entry.score === score && entry.stage === FIRST_STAGE_NUMBER && entry.kills === kills && DATE_PATTERN.test(entry.date),
        `the NORMAL table holds the run: score, stage reached, kills and date (${JSON.stringify(entry)})`);
    expect(first.text().includes(first.newRecordText(FIRST_RANK, NORMAL)), `GAME OVER shows "${first.newRecordText(FIRST_RANK, NORMAL)}"`);
    expect(await first.waitForChime() === ONE_PLAY, `${NEW_RECORD_SOUND} plays once after records.newRecordSoundDelayMs`);
    expect((await first.savedKeys()).has(HIGH_SCORES_DOCUMENT.key), "the table is saved as soon as the run ends");
    first.stop();

    const second = await startGame(store);
    expect(second.text().includes(second.bestRunText(entry)), `after a restart of the world the title shows "${second.bestRunText(entry)}"`);
    expect(await second.openRecords(() => second.tap(Key.Down), () => second.tap(Key.Enter)), "Enter on RECORDS opens the records view");
    const row = second.rowWith(`${FIRST_RANK}.`);
    expect(row.includes(String(score)) && row.includes(`${FIRST_STAGE_NUMBER}/${second.config.stages.length}`) && row.includes(entry.date),
        `the records view lists the run with its stage and date ("${row.trim()}")`);
    second.stop();
}

async function checkNewRecordMarker(): Promise<void> {
    log("--- NEW RECORD marks a run that enters a full table, with its rank, and never a worse one");
    const table = fullTable();
    const game = await startGame(storeWith([TIPS_SEEN, [HIGH_SCORES_DOCUMENT, {NORMAL: table}]]));
    const worstScore = table[table.length - 1].score;
    expect(await game.startRun() && await game.endRunWithScore(WORSE_SCORE), `a run scores ${WORSE_SCORE}, below the full table's last ${worstScore}`);
    expect(!game.text().includes(game.newRecordMarker()) && game.progress.newRecord === undefined
        && highScoreTableOf(game.progress.highScores, game.difficulty(NORMAL).name).every((entry, index) => entry.score === table[index].score),
    "the worse run shows no NEW RECORD and leaves the table as it was");
    expect(await game.waitForChime() === NO_PLAYS, "and plays no record chime");
    game.driver.tap(Key.Enter);
    expect(await game.driver.runUntil(() => game.driver.state.phase === TanksPhase.Playing, MAX_SCENE_FRAMES), "RETRY starts another run");
    await game.driver.step(SETTLE_FRAMES);
    expect(await game.endRunWithScore(BETTER_SCORE), `the next run ends with ${BETTER_SCORE}`);
    const rank = BETTER_RANK_INDEX + FIRST_RANK, after = highScoreTableOf(game.progress.highScores, game.difficulty(NORMAL).name);
    expect(game.text().includes(game.newRecordText(rank, NORMAL)) && after[BETTER_RANK_INDEX].score === BETTER_SCORE && after.length === table.length,
        `the better run shows "${game.newRecordText(rank, NORMAL)}" and pushes the last entry out`);
    expect(await game.waitForChime() === ONE_PLAY, "and plays the record chime");
    game.stop();
}

async function checkLockedDifficulty(): Promise<void> {
    log("--- a locked difficulty shows its unlock hint and cannot be chosen");
    const game = await startGame(storeWith([TIPS_SEEN]));
    expect(await game.focus(TanksMenuAction.Difficulty, () => game.tap(Key.Down)) && game.text().includes(game.difficultyRowText(NORMAL)),
        `Down focuses the DIFFICULTY row on "${game.difficultyRowText(NORMAL)}"`);
    await game.tap(Key.Right);
    expect(game.text().includes(game.difficultyRowText(HARD)) && game.text().includes(game.lockedText(HARD)) && game.options.difficulty === NORMAL,
        `Right shows HARD with "${game.lockedText(HARD)}" and keeps NORMAL as the run option`);
    await game.tap(Key.Enter);
    expect(game.text().includes(game.difficultyRowText(VETERAN)) && game.text().includes(game.lockedText(VETERAN)), "Enter on the row steps on to VETERAN, also locked");
    expect(await game.focus(TanksMenuAction.Play, () => game.tap(Key.Up)), "Up returns to PLAY");
    await game.tap(Key.Enter);
    await game.driver.step(MAX_SCENE_FRAMES);
    expect(game.driver.state.phase === TanksPhase.Title && game.driver.activeScene() === TITLE_SCENE_FILE, "PLAY does not start a locked difficulty");
    expect(!(await game.savedKeys()).has(RUN_OPTIONS_DOCUMENT.key), "browsing locked difficulties saves no run options");
    await game.focus(TanksMenuAction.Difficulty, () => game.tap(Key.Down));
    await game.tap(Key.Left);
    await game.tap(Key.Left);
    expect(game.text().includes(game.difficultyRowText(NORMAL)) && !game.text().includes(game.lockedText(HARD)), "Left twice comes back to NORMAL");
    expect(await game.startRun() && game.driver.state.difficulty === NORMAL, "PLAY starts the run on NORMAL");
    game.stop();
}

async function checkEasy(): Promise<void> {
    log("--- EASY is open from the start, below the default NORMAL, and clearing it unlocks nothing");
    const store = storeWith([TIPS_SEEN]), game = await startGame(store), easy = game.difficulty(EASY), normal = game.difficulty(NORMAL);
    expect(game.options.difficulty === NORMAL && game.text().includes(game.difficultyRowText(NORMAL)), "a new save starts on NORMAL");
    await game.focus(TanksMenuAction.Difficulty, () => game.tap(Key.Down));
    await game.tap(Key.Left);
    expect(game.text().includes(game.difficultyRowText(EASY)) && game.text().includes(easy.description) && game.options.difficulty === EASY, `Left chooses EASY, "${easy.description}"`);
    expect(easy.name === "EASY" && easy.scoreMultiplier < normal.scoreMultiplier, `EASY multiplies the score by ${easy.scoreMultiplier}, below NORMAL's ${normal.scoreMultiplier}`);
    const lives = Math.round(game.config.stages[FIRST_STAGE].botKillsToWin * easy.botKillsMultiplier);
    expect(await game.startRun() && game.driver.state.difficulty === EASY && game.rowWith(`STAGE ${FIRST_STAGE_NUMBER}/`).includes(`LIVES ${lives}`), `PLAY starts the run on EASY with ${lives} lives`);
    expect(await game.clearCampaign() && game.progress.unlocks.difficulties.size === NO_ENTRIES && game.progress.unlockedThisRun.length === NO_ENTRIES, "clearing the campaign on EASY unlocks nothing");
    await game.saveData.flush();
    game.stop();
    const again = await startGame(store);
    expect(again.options.difficulty === EASY, "the next session remembers EASY");
    again.stop();
    const old = await startGame(storeWith([TIPS_SEEN, [RUN_OPTIONS_DOCUMENT, {difficulty: "NORMAL"}], [HIGH_SCORES_DOCUMENT, {NORMAL: fullTable()}]]));
    expect(old.options.difficulty === NORMAL && old.text().includes(old.bestRunText(fullTable()[FIRST_ENTRY])), "a save from before EASY keeps its NORMAL choice and records");
    old.stop();
}

async function checkUnlockByClearing(): Promise<void> {
    log("--- clearing the campaign on NORMAL unlocks HARD, with a banner, and it stays unlocked");
    const store = storeWith([TIPS_SEEN]);
    const game = await startGame(store);
    expect(await game.startRun() && await game.clearCampaign(), "a NORMAL run jumps to the last stage and clears it");
    const unlocked = formatHudText(game.config.records.unlockedFormat, {difficulty: game.difficulty(HARD).name});
    expect(game.text().includes(unlocked) && game.progress.unlocks.difficulties.has(game.difficulty(HARD).name) && !game.progress.unlocks.difficulties.has(game.difficulty(VETERAN).name),
        `VICTORY announces "${unlocked}" and VETERAN stays locked`);
    expect(game.text().includes(game.newRecordText(FIRST_RANK, NORMAL)), "the same banner marks the run's NEW RECORD");
    await game.savedKeys();
    const saved = game.store.texts.get(UNLOCKS_DOCUMENT.key);
    expect(saved?.includes(game.difficulty(HARD).name) === true, "the unlock is saved at once");
    game.stop();

    const again = await startGame(store);
    await again.focus(TanksMenuAction.Difficulty, () => again.tap(Key.Down));
    await again.tap(Key.Right);
    expect(again.text().includes(again.difficultyRowText(HARD)) && !again.text().includes(again.lockedText(HARD)) && again.options.difficulty === HARD,
        "after a restart HARD shows unlocked and becomes the run option");
    expect(again.text().includes(again.difficulty(HARD).description), `the row's note describes HARD ("${again.difficulty(HARD).description}")`);
    expect(await again.startRun() && again.driver.state.difficulty === HARD, "PLAY starts the run on HARD");
    const stage = again.config.stages[FIRST_STAGE], target = Math.max(ONE_PLAY, Math.round(stage.botKillsToWin * again.difficulty(HARD).botKillsMultiplier));
    expect(again.rowWith(`STAGE ${FIRST_STAGE_NUMBER}/`).includes(`LIVES ${target}`), `HARD scales the bots' kill target, so the player's lives, to ${target}`);
    await again.saveData.flush();
    again.stop();

    const remembered = await startGame(store);
    expect(remembered.options.difficulty === HARD && remembered.text().includes(remembered.difficultyRowText(HARD)), "the next session remembers HARD");
    remembered.stop();
}

async function checkCorruptSave(): Promise<void> {
    log("--- a corrupt save falls back to defaults without errors");
    const store = new MemorySaveDataStore([
        [HIGH_SCORES_DOCUMENT.key, "{not json"],
        [UNLOCKS_DOCUMENT.key, saveDocumentText(UNLOCKS_DOCUMENT.version, {difficulties: "HARD"})],
        [RUN_OPTIONS_DOCUMENT.key, saveDocumentText(RUN_OPTIONS_DOCUMENT.version, {difficulty: HARD})],
        [TIPS_DOCUMENT.key, saveDocumentText(FUTURE_VERSION, {seen: true})],
    ]);
    const warningsBefore = warnings.length, errorsBefore = errors.length;
    const game = await startGame(store);
    const unreadable = warnings.slice(warningsBefore).filter(text => text.includes("unreadable")).length;
    expect(game.driver.state.phase === TanksPhase.Title && game.text().includes(game.config.hud.title.recordsPlaceholder) && game.text().includes(game.difficultyRowText(NORMAL)),
        "the game opens on its title with no best run and NORMAL chosen");
    expect(unreadable === UNREADABLE_DOCUMENTS && errors.length === errorsBefore, `each unreadable document warns once (${unreadable} warnings) and nothing errors`);
    expect(game.progress.unlocks.difficulties.size === NO_ENTRIES && game.options.difficulty === NORMAL && !game.progress.seenTips,
        "unlocks start empty, the run option falls back to NORMAL and the tips count as unseen");
    expect(await game.startRun(), "a run starts");
    await game.tap(Key.Space);
    await game.driver.step(SETTLE_FRAMES);
    expect(await game.endRunWithScore(WORSE_SCORE), "and ends");
    await game.saveData.flush();
    const reopened = await SaveData.open(store);
    expect(highScoreTableOf(reopened.load(HIGH_SCORES_DOCUMENT), game.difficulty(NORMAL).name)[FIRST_ENTRY]?.score === WORSE_SCORE && reopened.load(TIPS_DOCUMENT).seen,
        "the next record and the dismissed tips replace the corrupt documents with readable ones");
    game.stop();
}

async function checkResetProgress(): Promise<void> {
    log("--- RESET PROGRESS asks first: cancel keeps everything, confirm clears it");
    const hard = "HARD";
    const store = storeWith([TIPS_SEEN, [UNLOCKS_DOCUMENT, {difficulties: [hard]}], [HIGH_SCORES_DOCUMENT, {NORMAL: fullTable(), [hard]: fullTable()}], [RUN_OPTIONS_DOCUMENT, {difficulty: hard}]]);
    const game = await startGame(store);
    expect(game.options.difficulty === HARD && game.text().includes(game.difficultyRowText(HARD)), "the saved run option HARD loads on start");
    expect(await game.openRecords(() => game.tap(Key.Down), () => game.tap(Key.Enter)) && game.text().includes(`< ${hard} >`) && game.rowWith(`${TABLE_SIZE}.`).includes(String(fullTable()[LAST_ROW].score)),
        "RECORDS shows HARD's full table");
    const resetFocused = await game.focus(TanksMenuAction.ResetProgress, () => game.tap(Key.Down));
    await game.tap(Key.Enter);
    await game.driver.step(SETTLE_FRAMES);
    expect(resetFocused && game.text().includes(RESET_QUESTION) && game.driver.focusedAction() === TanksMenuAction.CancelReset,
        `RESET PROGRESS asks "${RESET_QUESTION}" with CANCEL focused`);
    await game.tap(Key.Enter);
    await game.driver.step(SETTLE_FRAMES);
    const kept = await game.savedKeys();
    expect(!game.text().includes(RESET_QUESTION) && kept.has(UNLOCKS_DOCUMENT.key) && kept.has(HIGH_SCORES_DOCUMENT.key) && game.rowWith(`${TABLE_SIZE}.`).includes(String(fullTable()[LAST_ROW].score)),
        "CANCEL closes the question and keeps the records and unlocks");
    expect(game.driver.focusedAction() === TanksMenuAction.ResetProgress, "focus returns to RESET PROGRESS");
    await game.tap(Key.Enter);
    await game.driver.step(SETTLE_FRAMES);
    const confirmFocused = await game.focus(TanksMenuAction.ConfirmReset, () => game.tap(Key.Tab));
    await game.tap(Key.Enter);
    await game.driver.step(SETTLE_FRAMES);
    const left = await game.savedKeys();
    expect(confirmFocused && !left.has(UNLOCKS_DOCUMENT.key) && !left.has(HIGH_SCORES_DOCUMENT.key) && !left.has(RUN_OPTIONS_DOCUMENT.key) && left.has(TIPS_DOCUMENT.key),
        `Tab to RESET and Enter erases the unlocks, records and run options, and keeps the tips (${[...left].join(", ")})`);
    expect(game.progress.unlocks.difficulties.size === NO_ENTRIES && game.options.difficulty === NORMAL && game.text().includes(`< ${game.difficulty(NORMAL).name} >`)
        && game.text().includes(game.config.records.emptyText), "the view goes back to NORMAL with no runs");
    await game.tap(Key.Right);
    expect(game.text().includes(game.lockedText(HARD)), "HARD is locked again");
    await game.tap(Key.Escape);
    await game.driver.step(SETTLE_FRAMES);
    expect(!game.text().includes(RECORDS_HEADING) && game.text().includes(game.config.hud.title.recordsPlaceholder) && game.driver.focusedAction() === TanksMenuAction.Records,
        "Esc returns to the title with RECORDS focused and no best run");
    game.stop();
}

async function checkFirstRunTips(): Promise<void> {
    log("--- the first run opens with the tips, once");
    const store = new MemorySaveDataStore();
    const game = await startGame(store), driver = game.driver, tips = game.config.tips;
    const dismissHint = formatHudText(tips.dismissHint, {anyButton: game.config.hud.hints.anyButton.keys});
    expect(await game.startRun() && game.text().includes(tips.heading) && game.text().includes(dismissHint), `the first stage of the first run shows "${tips.heading}" and "${dismissHint}"`);
    const tick = driver.tick();
    await driver.step(MAX_SCENE_FRAMES);
    expect(driver.state.paused && driver.ownTank() === undefined && driver.tick() === tick, "the stage waits frozen behind the tips, with no tank spawned yet");
    await game.tap(Key.Escape);
    await driver.step(SETTLE_FRAMES);
    expect(!game.text().includes(tips.heading) && !driver.menuShows(TanksMenuAction.Resume) && !driver.state.paused && driver.ownTank() !== undefined,
        "any key (Esc here) dismisses the tips without opening the pause menu, and the stage starts");
    expect(game.progress.seenTips && (await game.savedKeys()).has(TIPS_DOCUMENT.key), "the tips are saved as seen");
    expect(await game.endRunWithScore(WORSE_SCORE), "the run ends");
    driver.tap(Key.Enter);
    await driver.runUntil(() => driver.state.phase === TanksPhase.Playing && driver.ownTank() !== undefined, MAX_SCENE_FRAMES);
    await driver.step(SETTLE_FRAMES);
    expect(!game.text().includes(tips.heading) && !driver.state.paused, "RETRY starts without the tips");
    await game.saveData.flush();
    game.stop();
    const later = await startGame(store);
    expect(await later.startRun() && !later.text().includes(tips.heading) && !later.driver.state.paused, "a later session on the same save shows no tips");
    later.stop();
}

async function checkPadOnly(): Promise<void> {
    log("--- the pad alone chooses the difficulty and pages the records");
    const store = storeWith([TIPS_SEEN, [UNLOCKS_DOCUMENT, {difficulties: ["HARD"]}]]);
    const game = await startGame(store);
    game.driver.connectPad();
    const difficultyFocused = await game.focus(TanksMenuAction.Difficulty, () => game.tapPad(GamepadButton.DPadDown));
    await game.tapPad(GamepadButton.DPadRight);
    expect(difficultyFocused && game.text().includes(game.difficultyRowText(HARD)) && game.options.difficulty === HARD && (await game.savedKeys()).has(RUN_OPTIONS_DOCUMENT.key),
        "the d-pad reaches DIFFICULTY and Right chooses the unlocked HARD, saved as the run option");
    expect(await game.openRecords(() => game.tapPad(GamepadButton.DPadDown), () => game.tapPad(GamepadButton.South)) && game.text().includes(`< ${game.difficulty(HARD).name} >`),
        "South on RECORDS opens the view on HARD");
    await game.tapPad(GamepadButton.DPadLeft);
    expect(game.text().includes(`< ${game.difficulty(NORMAL).name} >`), "d-pad Left pages to NORMAL");
    await game.tapPad(GamepadButton.DPadRight);
    const resetFocused = await game.focus(TanksMenuAction.ResetProgress, () => game.tapPad(GamepadButton.DPadDown));
    await game.tapPad(GamepadButton.South);
    await game.driver.step(SETTLE_FRAMES);
    const asked = game.text().includes(RESET_QUESTION);
    await game.tapPad(GamepadButton.East);
    await game.driver.step(SETTLE_FRAMES);
    expect(resetFocused && asked && !game.text().includes(RESET_QUESTION) && game.progress.unlocks.difficulties.size === ONE_ROW, "South asks to reset and East cancels it");
    await game.tapPad(GamepadButton.East);
    await game.driver.step(SETTLE_FRAMES);
    expect(!game.text().includes(RECORDS_HEADING) && game.driver.focusedAction() === TanksMenuAction.Records, "East leaves the records view");
    await game.focus(TanksMenuAction.Play, () => game.tapPad(GamepadButton.DPadUp));
    game.driver.tapPad(GamepadButton.South);
    const started = await game.driver.runUntil(() => game.driver.state.phase === TanksPhase.Playing, MAX_SCENE_FRAMES);
    expect(started && game.driver.state.difficulty === HARD, "South on PLAY starts the run on HARD");
    game.stop();
}

function panelRows(rows: readonly string[]): {top: number, bottom: number} {
    return {top: rows.findIndex(row => row.includes(TOP_LEFT_CORNER)), bottom: rows.findIndex(row => row.includes(BOTTOM_LEFT_CORNER))};
}

async function checkFitsSmallTerminal(): Promise<void> {
    log("--- the title and the records view fit 80x24 with the widest values");
    const widest = fullTable().map((entry, index) => ({...entry, score: WIDEST_SCORE - index, kills: WIDEST_KILLS, stage: LAST_STAGE_NUMBER}));
    const store = storeWith([TIPS_SEEN, [UNLOCKS_DOCUMENT, {difficulties: ["HARD", "VETERAN"]}], [HIGH_SCORES_DOCUMENT, {VETERAN: widest}], [RUN_OPTIONS_DOCUMENT, {difficulty: "VETERAN"}],
        [CAMPAIGN_DOCUMENT, {VETERAN: {reachedStages: LAST_STAGE_NUMBER, stars: Array.from({length: LAST_STAGE_NUMBER}, () => ALL_STARS)}}]]);
    const game = await startGame(store), title = game.config.hud.title, rows = game.rows(), panel = panelRows(rows);
    const stages = game.config.stages.length, mostStars = stages * STARS_PER_STAGE;
    const stageRow = formatHudText(title.stageFormat, {stage: stages, stages, arena: game.config.arenas[game.config.stages[stages - FIRST_STAGE_NUMBER].arena].name, stars: stageStarsTextOf(game.config.hud.stars, ALL_STARS)});
    const modeRow = formatHudText(game.config.survival.hud.modeFormat, {mode: game.config.survival.hud.campaignName});
    const titleTexts = [title.logoLines[FIRST_ENTRY].trim(), "PLAY", modeRow, game.difficultyRowText(VETERAN), stageRow, `stars ${mostStars}/${mostStars}`, "RECORDS", "CO-OP", "SETTINGS", "QUIT", game.difficulty(VETERAN).description,
        game.bestRunText(widest[FIRST_ENTRY])];
    const missing = titleTexts.filter(text => !game.text().includes(text));
    expect(panel.top >= 0 && panel.bottom > panel.top && panel.bottom < TERMINAL_SIZE.rows && missing.length === NO_ENTRIES,
        `the 80x24 title shows its whole panel: logo, the eight buttons, the note, hints and best run (missing: ${missing.join(" | ") || "none"})`);
    expect(await game.openRecords(() => game.tap(Key.Down), () => game.tap(Key.Enter)), "RECORDS opens");
    const recordRows = game.rows(), recordsPanel = panelRows(recordRows);
    const listed = widest.every((entry, index) => game.rowWith(`${index + FIRST_RANK}.`).includes(String(entry.score)));
    expect(recordsPanel.top >= 0 && recordsPanel.bottom > recordsPanel.top && recordsPanel.bottom < TERMINAL_SIZE.rows && listed
        && game.text().includes("BACK") && game.text().includes("RESET PROGRESS") && game.text().includes(RECORDS_HEADING) && recordRows.every(row => row.length <= TERMINAL_SIZE.columns),
    "the 80x24 records view shows its heading, all ten rows and both buttons inside its border");
    game.stop();
}

function playerTankCount(world: World): number {
    let count = 0;
    const query = new EntityQuery(world, [Tank]);
    query.stream({read: {tank: Tank}}).forEach(({tank}) => {
        if (tank.playerNumber !== NO_PLAYER) count++;
    });
    query.dispose();
    return count;
}

function roundWinnerIn(world: World): number {
    let winner = NO_PLAYER;
    const query = new EntityQuery(world, [TankRound]);
    query.stream({read: {round: TankRound}}).forEach(({round}) => {
        winner = round.winnerPlayer;
    });
    query.dispose();
    return winner;
}

function setServerKills(world: World, player: number, kills: number): void {
    const query = new EntityQuery(world, [Tank]);
    query.stream({write: {tank: Tank}}).forEach(({tank}) => {
        if (tank.playerNumber === player) tank.kills = kills;
    });
    query.dispose();
}

async function checkOnlineWritesNoRecords(): Promise<void> {
    log("--- an online free-for-all round writes no solo records");
    const network = new MemoryNetwork({seed: NETWORK_SEED, conditions: NETWORK_CONDITIONS});
    const server = new App({platform: projectPlatform()}).createWorld();
    createSystems(server, NETWORK_SYSTEMS, NetworkRoles.Server);
    await TANKS_PROJECT.startProject(server, {directory: TANKS_PROJECT.directory, networkRoles: NetworkRoles.Server, hostSchemas: SERVER_HOST_SCHEMAS});
    server.resources.get(TanksConfig).online.serverMode = ServerMode.Versus;
    const listener = server.resources.getOrCreate(NetworkServer).listen(network.serverTransport, ANY_FREE_PORT, networkLinkSettingsOf(server), network.now);
    const store = storeWith([TIPS_SEEN]), client = new App({platform: projectPlatform()}).createDebugWorld();
    const networkClient = client.resources.insert(new NetworkClient(network.clientTransport, network.now));
    const saveData = await insertSaveData(client, store);
    await startCellsDemo(client, new AnsiCellPresenter(new MemoryTerminal(TERMINAL_SIZE)), TANKS_PROJECT);
    const step = async (): Promise<void> => {
        network.advance(FRAME_MS);
        server.step(FRAME_MS);
        client.step(FRAME_MS);
        await pendingWorkSettled();
    };
    const runUntil = async (done: () => boolean): Promise<boolean> => {
        for (let tick = 0; tick < MAX_ONLINE_TICKS && !done(); tick++) await step();
        return done();
    };
    networkClient.connect(memoryNetworkUrl(listener.port));
    const joined = await runUntil(() => networkClient.state === NetworkClientState.Connected && playerTankCount(client) === ONE_PLAY);
    setServerKills(server, FIRST_PLAYER, server.resources.get(TanksConfig).freeForAll.killsToWin);
    const won = await runUntil(() => roundWinnerIn(client) === FIRST_PLAYER);
    const reset = await runUntil(() => roundWinnerIn(client) === NO_PLAYER);
    await saveData.flush();
    const progress = client.resources.get(TanksProgress);
    expect(joined && won && reset && progress.newRecord === undefined && [...progress.highScores.values()].every(table => table.length === NO_ENTRIES) && !store.texts.has(HIGH_SCORES_DOCUMENT.key),
        "the client wins an online round and records nothing");
    expect(server.resources.tryGet(TanksProgress) === undefined && server.resources.tryGet(SaveData) === undefined, "the server never loads or saves progress");
    client.stop();
    server.stop();
}

async function main(): Promise<void> {
    await checkRecordLandsAndPersists();
    await checkNewRecordMarker();
    await checkLockedDifficulty();
    await checkEasy();
    await checkUnlockByClearing();
    await checkCorruptSave();
    await checkResetProgress();
    await checkFirstRunTips();
    await checkPadOnly();
    await checkFitsSmallTerminal();
    await checkOnlineWritesNoRecords();
    expect(errors.length === 0, `no errors logged${errors.length > 0 ? ": " + errors.join(" | ") : ""}`);
    consoleOverride.removeConsoleEventListener(recorder);
    if (failures > 0) {
        console.error(`${failures} tanks progress integration failures`);
        process.exit(1);
    }
    log("tanks progress integration test OK");
    process.exit(0);
}

void main();
