import {nodeText, shipSelectionOf} from "../../support/swarm/hudNodes";
import {App, commandBufferOf, EntityQuery} from "../../../src/engine/core";
import type {DebugWorld, Entity} from "../../../src/engine/core";
import {Input, InputDevice, Key, keyForCharacter, NO_MODIFIERS} from "../../../src/engine/input";
import type {Modifiers} from "../../../src/engine/input";
import {consoleOverride} from "../../../src/engine/debugging";
import {originalConsole} from "../../../src/engine/debugging/originalConsole";
import {MemoryPlatform, MemoryTerminal} from "../../../src/engine/testing/memoryPlatform";
import {MemorySaveDataStore, SaveData, saveDocumentText} from "../../../src/engine/saveData";
import type {SaveDataStore, SaveDataTexts} from "../../../src/engine/saveData";
import {PrefabSpawner, requirePrefab, SceneLoader} from "../../../src/engine/scene";
import {COLUMN_METRICS, formatHudLines, lineWidthUnits, UI_GLYPH_SOURCES, UiFocus, UiSize, UiText} from "../../../src/engine/ui";
import {AnsiCellPresenter, nodePlatform} from "../../../src/hosts/terminal";
import type {TerminalSize} from "../../../src/hosts/terminal";
import {TerminalScreen} from "../../support/terminalScreen";
import {startCellsDemo, SWARM_PROJECT} from "../../support/demoProjects";
import {seededSwarmFiles} from "../../support/demoFrameHashLaunch";
import {pendingWorkSettled} from "../../support/demoFrameHashScripts";
import {Boss} from "../../../demo/swarm/scripts/bosses/bossComponents";
import {Enemy} from "../../../demo/swarm/scripts/enemies/enemyComponents";
import {Ship} from "../../../demo/swarm/scripts/player/shipComponents";
import {SwarmHud} from "../../../demo/swarm/scripts/ui/hud/hudComponents";
import {SwarmSettingAction, SwarmSettingButton, SwarmSettingsMenu, SwarmSettingValue} from "../../../demo/swarm/scripts/ui/settings/settingsComponents";
import {settingOf} from "../../../demo/swarm/scripts/ui/settings/settingRows";
import {BossKind, SwarmConfig, SwarmPhase, SwarmRunOptions, SwarmState} from "../../../demo/swarm/generated/config";
import type {TipConfig} from "../../../demo/swarm/generated/config";
import {fullLogoRow} from "../../support/swarm/screens";
import {offerAugments} from "../../../demo/swarm/scripts/augments/augmentOffers";
import {hintValuesFor} from "../../../demo/swarm/scripts/input/controlHints";
import {SWARM_CONFIG_FILE} from "../../../demo/swarm/scripts/session";
import {LocalPosition} from "../../../src/engine/translation";
import {FULL_TURN_RAD} from "../../../src/engine/math/units";
import {highScoreTable, HighScoreMode} from "../../../demo/swarm/scripts/progress/highScores";
import {HIGH_SCORES_DOCUMENT, RUN_OPTIONS_DOCUMENT, SETTINGS_DOCUMENT, TIPS_DOCUMENT, UNLOCKS_DOCUMENT} from "../../../demo/swarm/scripts/progress/saveDocuments";
import {SwarmProgress} from "../../../demo/swarm/scripts/progress/progress";
import {TITLE_SCENE_FILE} from "../../../demo/swarm/scripts/flow/runTransitions";

const SEED = 20261113;
const FRAME_MS = 1000 / 60;
const TERMINAL_SIZE: TerminalSize = {columns: 120, rows: 40};
const SMALL_TERMINAL_SIZE: TerminalSize = {columns: 80, rows: 24};
const SETTLE_FRAMES = 3;
const START_FRAMES = 2;
const MAX_WAIT_FRAMES = 600;
const BANNER_FRAMES = 200;
const MAX_QUEUED_BANNERS_FRAMES = 3000;
const FIRST_SCORE = 4321;
const SECOND_SCORE = 1200;
const FIRST_WAVE_REACHED = 3;
const FIRST_BEST_COMBO = 7;
const BULWARK = "BULWARK";
const STRIKER = "STRIKER";
const HARD = "HARD";
const NORMAL = "NORMAL";
const EASY = "EASY";
const BULWARK_WAVE = 5;
const JUGGERNAUT_WAVE = 10;
const HARD_WAVE = 11;
const STRIKER_MODEL = 2;
const HARD_DIFFICULTY = 1;
const EASY_DIFFICULTY = 2;
const NEW_HIGH_SCORE = "NEW HIGH SCORE";
const BULWARK_LOCK = "LOCKED - reach wave 5";
const HARD_LOCK = "LOCKED - clear wave 10 on Normal";
const LOCKED_PROMPT = "locked: choose an unlocked ship and difficulty";
const RESET_PROGRESS_QUESTION = "Reset progress?";
const NEXT_UNLOCK_HARD = "NEXT UNLOCK  HARD - clear wave 10 on Normal";
const NO_MEDALS_TEXT = "no medals";
const NO_SCORES = "no scores yet";
const SHIP_PICKER = "SHIP        <";
const SOLO_TABLE = "HIGH SCORES   SOLO";
const COOP_TABLE = "HIGH SCORES   CO-OP";
const FIRST_LOGO_ROW = 0;
const TIP_SWARMER = "SWARMER";
const TIP_SWARMER_FIELD = "SwarmConfig.waves.enemies[SWARMER].prefab";
const TIP_RING_FRACTION = 0.5;
const EXTRA_FRAME = 1;
const ONE_MORE_ENEMY = 1;
const LINE_SEPARATOR = "\n";
const MAX_TABS = 40;
const OUT_OF_RANGE_LIVES = 99;
const FIRST_WAVE_FIELD = "waves.firstWave";
const CTRL: Modifiers = {...NO_MODIFIERS, ctrl: true};
const MAX_CLOSE_PRESSES = 3;
const TABLE_SIZE = 10;
const TOP_SCORE = 90000;
const SCORE_STEP = 7000;
const SAFE_LIVES = 99;
const NO_TEXT = "";
const NO_COLUMNS = 0;
const LONGEST_PILOT_NAME = "MAXIMILIANUS";
const WORST_CASE_DISTINCT_AUGMENTS = 12;
const WORST_CASE_SCORE = 9876543;
const WORST_CASE_WAVE = 24;
const WORST_CASE_COMBO = 123;
const EVERY_OTHER = 2;
const NOT_PICKED = 0;
const ONE_PICK = 1;
const TWO_PICKS = 2;
const ONE_LIFE = 1;
const HUD_FIT_FRAMES = 60;
const WIDE_AUGMENTS = 3;
const LAST_LIFE_TEXT = "LAST LIFE";
const MAGAZINE_TEXT = "MAG ";
const OVERFLOW_SUFFIX = " more";
const WIDE_STATUS_TEXT = "   SCORE ";
const FPS_TEXT = "FPS ";
const MEDAL_TEXT = "MEDAL EARNED";
const UNLOCK_TEXT = "UNLOCKED";
const MAX_PICKS = 5;
const LIVES_FIELD = "ship.startLives";
const CUSTOM_TEXT = "CUSTOM";
const CUSTOM_STATUS = `${NORMAL} ${CUSTOM_TEXT}`;
const CUSTOM_RUN_NOTE = "CUSTOM RUN   score and unlocks not recorded";
const SAVED_PILOT = "MAV";
const SAVED_MASTER_VOLUME = 0.5;
const SHOW_FPS_FIELD = "showFps";
const ENEMIES_TEXT = "ENEMIES ";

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
recorder.log = () => undefined;
consoleOverride.removeConsoleEventListener(originalConsole);
consoleOverride.addConsoleEventListener(recorder);

class ProgressRun {
    public readonly input: Input;

    public constructor(public readonly world: DebugWorld, private readonly terminal: MemoryTerminal, private readonly screen: TerminalScreen) {
        this.input = world.resources.getOrCreate(Input);
    }

    public get state(): SwarmState {
        return this.world.resources.get(SwarmState);
    }

    public get progress(): SwarmProgress {
        return this.world.resources.get(SwarmProgress);
    }

    public get saveData(): SaveData {
        return this.world.resources.get(SaveData);
    }

    public get options(): SwarmRunOptions {
        return this.world.resources.get(SwarmRunOptions);
    }

    public text(): string {
        return this.screen.text();
    }

    public step(frames: number = 1): void {
        for (let frame = 0; frame < frames; frame++) {
            this.world.step(FRAME_MS);
            this.screen.write(this.terminal.text());
            this.terminal.clear();
        }
    }

    public tap(key: Key, modifiers: Modifiers = NO_MODIFIERS): void {
        this.input.enqueue({type: "keyDown", key, repeat: false, ...modifiers});
        this.input.enqueue({type: "keyUp", key, ...modifiers});
        this.step(SETTLE_FRAMES);
    }

    public typeText(text: string): void {
        for (const character of text) {
            const typed = keyForCharacter(character);
            if (typed !== undefined) this.input.enqueue({type: "keyDown", key: typed.key, repeat: false, ...NO_MODIFIERS, shift: typed.shift});
            this.input.enqueue({type: "text", text: character});
            if (typed !== undefined) this.input.enqueue({type: "keyUp", key: typed.key, ...NO_MODIFIERS, shift: typed.shift});
        }
        this.step(SETTLE_FRAMES);
    }

    public runUntil(done: () => boolean, maxFrames: number = MAX_WAIT_FRAMES): boolean {
        for (let frame = 0; frame < maxFrames && !done(); frame++) this.step();
        return done();
    }

    public async startRun(): Promise<boolean> {
        this.tap(Key.Enter);
        await pendingWorkSettled();
        this.step(START_FRAMES);
        return this.state.phase === SwarmPhase.Playing;
    }

    public endRun(score: number): void {
        this.state.score = score;
        this.state.phase = SwarmPhase.GameOver;
        this.step(SETTLE_FRAMES);
    }

    public onTitle(): boolean {
        return this.state.phase === SwarmPhase.Title && this.world.resources.get(SceneLoader).active()?.path === TITLE_SCENE_FILE;
    }
}

async function startSwarm(store: SaveDataStore, size: TerminalSize = TERMINAL_SIZE): Promise<ProgressRun> {
    const terminal = new MemoryTerminal(size);
    const screen = new TerminalScreen(size.columns, size.rows);
    const world = new App({platform: new MemoryPlatform({fileSource: seededSwarmFiles(nodePlatform().files, SEED), inflate: nodePlatform().inflate})}).createDebugWorld();
    world.resources.insert(await SaveData.open(store));
    await startCellsDemo(world, new AnsiCellPresenter(terminal), SWARM_PROJECT);
    const run = new ProgressRun(world, terminal, screen);
    run.step(SETTLE_FRAMES);
    return run;
}

async function savedTexts(run: ProgressRun, store: MemorySaveDataStore): Promise<SaveDataTexts> {
    await run.saveData.flush();
    return store.texts;
}

function bossOfKind(world: DebugWorld, kind: BossKind): Entity | undefined {
    const query = new EntityQuery(world, [Boss, Enemy]);
    let found: Entity | undefined;
    query.stream({read: {boss: Boss}}, {includeEntity: true}).forEach(({entity, boss}) => {
        if (boss.kind === kind) found = entity;
    });
    query.dispose();
    return found;
}

function settingButton(world: DebugWorld, action: SwarmSettingAction): Entity | undefined {
    const query = new EntityQuery(world, [SwarmSettingButton]);
    let found: Entity | undefined;
    query.stream({read: {button: SwarmSettingButton}}, {includeEntity: true}).forEach(({entity, button}) => {
        if (button.action === action) found = entity;
    });
    query.dispose();
    return found;
}

function press(run: ProgressRun, button: Entity | undefined): boolean {
    if (button === undefined) return false;
    run.world.resources.get(UiFocus).focus(button);
    run.step();
    run.tap(Key.Enter);
    return true;
}

async function checkHighScores(): Promise<void> {
    log("--- high scores are recorded, shown and kept");
    const store = new MemorySaveDataStore();
    const first = await startSwarm(store);
    expect(await first.startRun(), "Enter starts a solo run on the default ship and difficulty");
    first.state.wave = FIRST_WAVE_REACHED;
    first.state.bestCombo = FIRST_BEST_COMBO;
    first.endRun(FIRST_SCORE);
    const table = highScoreTable(first.progress.highScores, HighScoreMode.Solo, NORMAL);
    expect(table.length === 1 && table[0].score === FIRST_SCORE && table[0].wave === FIRST_WAVE_REACHED && table[0].bestCombo === FIRST_BEST_COMBO && table[0].ship === "INTERCEPTOR",
        `game over records score, wave, ship and best combo in the solo ${NORMAL} table (${JSON.stringify(table[0])})`);
    expect(/^\d{4}-\d{2}-\d{2}$/.test(table[0]?.date ?? ""), `the entry carries the date (${table[0]?.date})`);
    expect(first.text().includes("GAME OVER") && first.text().includes(`${FIRST_SCORE}`) && first.text().includes(NEW_HIGH_SCORE),
        `the game over screen lists the run and marks it ${NEW_HIGH_SCORE}`);
    expect((await savedTexts(first, store)).has(HIGH_SCORES_DOCUMENT.key), "the table is saved as soon as the run ends");
    first.tap(Key.R);
    first.step(SETTLE_FRAMES);
    expect(first.state.phase === SwarmPhase.Playing, `R restarts (${first.state.phase})`);
    first.endRun(SECOND_SCORE);
    const lines = first.text().split("\n");
    const firstLine = lines.findIndex(line => line.includes(`1. ${FIRST_SCORE}`)), secondLine = lines.findIndex(line => line.includes(`2. ${SECOND_SCORE}`));
    expect(firstLine >= 0 && secondLine > firstLine && lines[secondLine].includes(NEW_HIGH_SCORE) && !lines[firstLine].includes(NEW_HIGH_SCORE),
        "a lower second score ranks below the first and only it is marked new");
    expect(firstLine >= 0 && secondLine >= 0 && lines[firstLine].indexOf("W3") === lines[secondLine].indexOf("W1"), "the table's columns line up under the centred banner");
    await first.saveData.flush();
    first.world.stop();

    const second = await startSwarm(store);
    expect(!second.text().includes(`${FIRST_SCORE}`) && second.text().includes(SHIP_PICKER), "the title shows the ship and difficulty, not the table, by default");
    second.tap(Key.H);
    expect(second.text().includes("HIGH SCORES   SOLO   NORMAL") && second.text().includes(`${FIRST_SCORE}`) && second.text().includes(`${SECOND_SCORE}`) && second.text().includes(table[0]?.date ?? "?"),
        "after a restart against the same store, H shows the solo table with both runs and their date");
    second.tap(Key.H);
    expect(second.text().includes("HIGH SCORES   CO-OP   NORMAL") && second.text().includes(NO_SCORES), "H again shows the empty co-op table");
    second.tap(Key.H);
    expect(second.text().includes(SHIP_PICKER) && !second.text().includes(SOLO_TABLE) && !second.text().includes(COOP_TABLE), "a third H hides the table and brings back the ship and difficulty");
    second.world.stop();
}

async function checkLockedOptions(): Promise<void> {
    log("--- locked options cannot be chosen");
    const store = new MemorySaveDataStore();
    const run = await startSwarm(store);
    run.tap(Key.D);
    expect(run.text().includes(`< ${BULWARK} >`) && run.text().includes(BULWARK_LOCK) && run.text().includes(LOCKED_PROMPT) && run.options.ship === 0,
        `D shows the ${BULWARK} greyed with "${BULWARK_LOCK}" but keeps the chosen ship (${run.options.ship})`);
    run.tap(Key.Enter);
    await pendingWorkSettled();
    run.step(SETTLE_FRAMES);
    expect(run.onTitle(), `Enter on a locked ship does not start a run (${run.state.phase})`);
    run.tap(Key.A);
    run.tap(Key.W);
    run.tap(Key.D);
    expect(run.text().includes(`< ${HARD} >`) && run.text().includes(HARD_LOCK) && run.options.difficulty === 0, `W then D show ${HARD} locked with "${HARD_LOCK}"`);
    run.tap(Key.S);
    run.tap(Key.Enter);
    await pendingWorkSettled();
    run.step(SETTLE_FRAMES);
    expect(run.onTitle(), "Enter on a locked difficulty does not start a run either");
    expect(!(await savedTexts(run, store)).has(RUN_OPTIONS_DOCUMENT.key), "browsing locked options saves no run options");
    run.tap(Key.W);
    run.tap(Key.A);
    run.tap(Key.S);
    expect(await run.startRun(), "back on the unlocked ship and difficulty, Enter starts");
    run.world.stop();
}

async function checkUnlocks(): Promise<void> {
    log("--- unlocks fire, show a banner and persist");
    const store = new MemorySaveDataStore();
    const run = await startSwarm(store);
    expect(await run.startRun(), "a run starts");
    run.state.wave = BULWARK_WAVE;
    run.step();
    expect(run.progress.unlocks.ships.has(BULWARK), `reaching wave ${BULWARK_WAVE} unlocks the ${BULWARK} in the same frame`);
    expect(run.runUntil(() => run.text().includes(`SHIP UNLOCKED   ${BULWARK}`)), `a banner announces the ${BULWARK}`);
    expect((await savedTexts(run, store)).get(UNLOCKS_DOCUMENT.key)?.includes(BULWARK) === true, `the ${BULWARK} unlock is saved at once`);
    run.state.lives = SAFE_LIVES;
    run.state.wave = JUGGERNAUT_WAVE;
    run.state.intermissionRemainingMs = FRAME_MS;
    expect(run.runUntil(() => bossOfKind(run.world, BossKind.Juggernaut) !== undefined), "the Juggernaut arrives on its boss wave");
    run.step();
    expect(!run.progress.unlocks.ships.has(STRIKER), `the ${STRIKER} stays locked while the Juggernaut lives`);
    const juggernaut = bossOfKind(run.world, BossKind.Juggernaut)!;
    run.world.entityManager.getComponent<Enemy>(juggernaut, Enemy)!.hitPoints = 0;
    commandBufferOf(run.world).destroyEntity(juggernaut);
    run.step();
    expect(run.progress.unlocks.ships.has(STRIKER), `defeating the Juggernaut unlocks the ${STRIKER}`);
    expect(!run.progress.unlocks.difficulties.has(HARD), `${HARD} stays locked until wave ${JUGGERNAUT_WAVE} is cleared`);
    run.state.wave = HARD_WAVE;
    run.step();
    expect(run.progress.unlocks.difficulties.has(HARD), `clearing wave ${JUGGERNAUT_WAVE} on ${NORMAL} unlocks ${HARD}`);
    expect(run.runUntil(() => run.state.phase === SwarmPhase.Choosing), `the augment choice opens after wave ${JUGGERNAUT_WAVE}`);
    run.step(BANNER_FRAMES);
    expect(run.state.phase === SwarmPhase.Choosing && !run.text().includes(UNLOCK_TEXT), "the unlock banners wait while the augment choice is open");
    for (let pick = 0; pick < MAX_PICKS && run.state.phase === SwarmPhase.Choosing; pick++) run.tap(Key.Num1);
    expect(run.state.phase === SwarmPhase.Playing, `picking closes the augment choice (${run.state.phase})`);
    expect(run.runUntil(() => run.text().includes(`SHIP UNLOCKED   ${STRIKER}`), MAX_QUEUED_BANNERS_FRAMES) && run.runUntil(() => run.text().includes(`DIFFICULTY UNLOCKED   ${HARD}`), MAX_QUEUED_BANNERS_FRAMES),
        "once the choice closes, each later unlock gets its own banner in turn");
    expect(run.runUntil(() => run.progress.notices.length === 0, MAX_QUEUED_BANNERS_FRAMES), "the medals queued behind them follow");
    run.step(BANNER_FRAMES);
    expect(!run.text().includes(UNLOCK_TEXT) && !run.text().includes(MEDAL_TEXT), "the banners go away");
    await run.saveData.flush();
    run.world.stop();

    const again = await startSwarm(store);
    again.tap(Key.D);
    again.tap(Key.D);
    again.tap(Key.W);
    again.tap(Key.D);
    again.tap(Key.S);
    expect(!again.text().includes("LOCKED") && again.text().includes(`< ${STRIKER} >`) && again.text().includes(`< ${HARD} >`), "after a restart the unlocked options show without locks");
    expect(await again.startRun() && again.state.difficulty === HARD_DIFFICULTY && again.options.ship === STRIKER_MODEL, `a run starts on the ${STRIKER} and ${HARD}`);
    await again.saveData.flush();
    again.world.stop();

    const remembered = await startSwarm(store);
    expect(remembered.options.ship === STRIKER_MODEL && remembered.options.difficulty === HARD_DIFFICULTY && remembered.text().includes(`< ${STRIKER} >`),
        "the next session remembers the chosen ship and difficulty");
    remembered.world.stop();
}

function defeatJuggernaut(run: ProgressRun): boolean {
    run.state.lives = SAFE_LIVES;
    run.state.wave = JUGGERNAUT_WAVE;
    run.state.intermissionRemainingMs = FRAME_MS;
    if (!run.runUntil(() => bossOfKind(run.world, BossKind.Juggernaut) !== undefined)) return false;
    run.step();
    const juggernaut = bossOfKind(run.world, BossKind.Juggernaut)!;
    run.world.entityManager.getComponent<Enemy>(juggernaut, Enemy)!.hitPoints = 0;
    commandBufferOf(run.world).destroyEntity(juggernaut);
    run.step();
    return true;
}

async function checkEasy(): Promise<void> {
    log(`--- ${EASY} starts unlocked, keeps its own scores and unlocks ships only`);
    const store = new MemorySaveDataStore();
    const run = await startSwarm(store);
    run.tap(Key.W);
    run.tap(Key.A);
    run.tap(Key.S);
    expect(run.options.difficulty === EASY_DIFFICULTY && run.text().includes(`< ${EASY} >`) && !run.text().includes("LOCKED") && nodeText(run.world, shipSelectionOf(run.world)!.difficultyText).includes(NO_MEDALS_TEXT),
        `a new player reaches ${EASY} one step left of ${NORMAL}, unlocked, and reads that it earns no medals`);
    expect((await savedTexts(run, store)).get(RUN_OPTIONS_DOCUMENT.key)?.includes(`"${EASY}"`) === true, "the choice is saved by name");
    expect(await run.startRun() && run.state.difficulty === EASY_DIFFICULTY && !run.state.customRun, `a run starts on ${EASY} and is not a custom run`);
    run.state.wave = BULWARK_WAVE;
    run.step();
    expect(run.progress.unlocks.ships.has(BULWARK), `reaching wave ${BULWARK_WAVE} unlocks the ${BULWARK}`);
    expect(defeatJuggernaut(run) && run.progress.unlocks.ships.has(STRIKER), `defeating the Juggernaut unlocks the ${STRIKER}`);
    run.state.wave = HARD_WAVE;
    run.step();
    expect(!run.progress.unlocks.difficulties.has(HARD) && run.progress.unlocks.medals.size === 0, `clearing wave ${JUGGERNAUT_WAVE} leaves ${HARD} and the medals locked`);
    run.endRun(FIRST_SCORE);
    const scoresOf = (difficulty: string) => highScoreTable(run.progress.highScores, HighScoreMode.Solo, difficulty);
    expect(scoresOf(EASY).length === 1 && scoresOf(EASY)[0].score === FIRST_SCORE && scoresOf(NORMAL).length === 0 && scoresOf(HARD).length === 0, `the score goes to the ${EASY} table only`);
    expect(run.text().includes(`${SOLO_TABLE}   ${EASY}`) && run.text().includes(NEW_HIGH_SCORE), `the game over screen shows the ${EASY} table with the new score`);
    expect(run.text().includes(NEXT_UNLOCK_HARD) && !run.text().includes(`${NEXT_UNLOCK_HARD} (`), `the next unlock names ${NORMAL} and counts no ${EASY} wave towards it`);
    await run.saveData.flush();
    run.world.stop();

    const again = await startSwarm(store);
    expect(again.options.difficulty === EASY_DIFFICULTY && again.text().includes(`< ${EASY} >`), `the next session remembers ${EASY}`);
    again.tap(Key.H);
    expect(again.text().includes(`${SOLO_TABLE}   ${EASY}`) && again.text().includes(`${FIRST_SCORE}`), `HIGH SCORES shows the solo ${EASY} table`);
    again.tap(Key.H);
    expect(again.text().includes(`${COOP_TABLE}   ${EASY}`) && again.text().includes(NO_SCORES), `and the empty co-op ${EASY} table`);
    again.tap(Key.H);
    again.tap(Key.W);
    again.tap(Key.D);
    again.tap(Key.H);
    expect(again.text().includes(`${SOLO_TABLE}   ${NORMAL}`) && again.text().includes(NO_SCORES), `the ${NORMAL} table stays empty`);
    again.world.stop();
}

async function checkResetProgress(): Promise<void> {
    log("--- reset progress clears everything");
    const store = new MemorySaveDataStore([
        [UNLOCKS_DOCUMENT.key, saveDocumentText(1, {ships: [BULWARK, STRIKER], difficulties: [HARD]})],
        [HIGH_SCORES_DOCUMENT.key, saveDocumentText(1, {solo: {[NORMAL]: [{score: FIRST_SCORE, wave: 4, ship: BULWARK, bestCombo: 3, date: "2026-12-01"}]}, coop: {}})],
        [RUN_OPTIONS_DOCUMENT.key, saveDocumentText(1, {ship: STRIKER, difficulty: HARD})],
    ]);
    const run = await startSwarm(store);
    expect(run.options.ship === STRIKER_MODEL && run.options.difficulty === HARD_DIFFICULTY, "saved run options load on start");
    run.tap(Key.O);
    expect(press(run, settingButton(run.world, SwarmSettingAction.ResetProgress)) && run.text().includes(RESET_PROGRESS_QUESTION), `RESET PROGRESS asks "${RESET_PROGRESS_QUESTION}"`);
    for (let tab = 0; tab < MAX_TABS && run.world.resources.get(UiFocus).focused !== settingButton(run.world, SwarmSettingAction.ConfirmReset); tab++) run.tap(Key.Tab);
    run.tap(Key.Enter);
    const texts = await savedTexts(run, store);
    expect(!texts.has(UNLOCKS_DOCUMENT.key) && !texts.has(HIGH_SCORES_DOCUMENT.key) && !texts.has(RUN_OPTIONS_DOCUMENT.key),
        `confirming removes the saved unlocks, scores and run options (${[...texts.keys()].join(", ") || "none left"})`);
    expect(run.progress.unlocks.ships.size === 0 && run.progress.unlocks.difficulties.size === 0 && highScoreTable(run.progress.highScores, HighScoreMode.Solo, NORMAL).length === 0,
        "the unlocks and high scores in memory are cleared");
    expect(run.options.ship === 0 && run.options.difficulty === 0, "the run options go back to the defaults");
    run.tap(Key.Escape);
    run.tap(Key.D);
    expect(run.text().includes(BULWARK_LOCK), `the ${BULWARK} is locked again`);
    run.tap(Key.A);
    run.tap(Key.H);
    expect(run.text().includes(NO_SCORES), "the solo table is empty again");
    run.world.stop();
}

function settingsMenuOpen(world: DebugWorld): boolean {
    const query = new EntityQuery(world, [SwarmSettingsMenu]);
    const open = query.hasEntity();
    query.dispose();
    return open;
}

function settingValue(world: DebugWorld, field: string): Entity | undefined {
    const query = new EntityQuery(world, [SwarmSettingValue]);
    let found: Entity | undefined;
    query.stream({read: {value: SwarmSettingValue}}, {includeEntity: true}).forEach(({entity}) => {
        if (settingOf(world.entityManager, entity)?.field === field) found = entity;
    });
    query.dispose();
    return found;
}

async function checkSkippedStartWave(): Promise<void> {
    log("--- a run started past the first wave unlocks nothing");
    const store = new MemorySaveDataStore();
    const run = await startSwarm(store);
    run.tap(Key.O);
    const firstWave = settingValue(run.world, FIRST_WAVE_FIELD);
    if (firstWave !== undefined) {
        run.world.resources.get(UiFocus).focus(firstWave);
        run.step();
        run.tap(Key.A, CTRL);
        run.typeText(String(BULWARK_WAVE));
        run.tap(Key.Enter);
    }
    closeSettings(run);
    const config = run.world.resources.get(SwarmConfig);
    expect(firstWave !== undefined && config.waves.firstWave === BULWARK_WAVE, `the settings menu moves the first wave to ${BULWARK_WAVE} (${config.waves.firstWave})`);
    expect(await run.startRun() && run.state.wave === BULWARK_WAVE && run.state.startWave === BULWARK_WAVE && run.state.customRun,
        `the run starts on wave ${run.state.wave}, records it as its start wave (${run.state.startWave}) and counts as a custom run`);
    run.step(SETTLE_FRAMES);
    run.state.wave = HARD_WAVE;
    run.step(SETTLE_FRAMES);
    expect(run.progress.unlocks.ships.size === 0 && run.progress.unlocks.difficulties.size === 0 && !run.text().includes("UNLOCKED"),
        `a run that started on wave ${BULWARK_WAVE} unlocks neither the ${BULWARK} nor ${HARD}, even past wave ${JUGGERNAUT_WAVE}`);
    expect(!(await savedTexts(run, store)).has(UNLOCKS_DOCUMENT.key), "and saves no unlocks");
    run.world.stop();
}

function closeSettings(run: ProgressRun): void {
    for (let press = 0; press < MAX_CLOSE_PRESSES && settingsMenuOpen(run.world); press++) run.tap(Key.Escape);
}

async function checkCustomRuns(): Promise<void> {
    log("--- a run on tuned settings is custom: it records no score and unlocks nothing");
    const store = new MemorySaveDataStore();
    const run = await startSwarm(store);
    const config = run.world.resources.get(SwarmConfig), shippedLives = config.ship.startLives;
    run.tap(Key.O);
    const lives = settingValue(run.world, LIVES_FIELD);
    if (lives !== undefined) {
        run.world.resources.get(UiFocus).focus(lives);
        run.step();
        run.tap(Key.Right);
    }
    closeSettings(run);
    expect(lives !== undefined && config.ship.startLives === shippedLives + 1, `the settings menu raises the start lives (${shippedLives} -> ${config.ship.startLives})`);
    expect(await run.startRun() && run.state.customRun, "a run started with more start lives than the config asset ships is custom");
    const status = hudRowTexts(run.world)?.status ?? NO_TEXT;
    expect(status.includes(CUSTOM_STATUS), `the HUD status reads ${CUSTOM_STATUS} where the difficulty sits ("${status}")`);
    run.state.wave = BULWARK_WAVE;
    run.step(SETTLE_FRAMES);
    expect(run.progress.unlocks.ships.size === 0 && !run.text().includes(UNLOCK_TEXT), `reaching wave ${BULWARK_WAVE} in a custom run unlocks no ship`);
    run.endRun(FIRST_SCORE);
    expect(highScoreTable(run.progress.highScores, HighScoreMode.Solo, NORMAL).length === 0 && run.progress.newHighScore === undefined,
        "the custom run's score enters no high score table");
    expect(run.text().includes("GAME OVER") && run.text().includes(CUSTOM_RUN_NOTE) && !run.text().includes(NEW_HIGH_SCORE),
        `the game over screen says "${CUSTOM_RUN_NOTE}" in place of a ${NEW_HIGH_SCORE} mark`);
    const texts = await savedTexts(run, store);
    expect(!texts.has(HIGH_SCORES_DOCUMENT.key) && !texts.has(UNLOCKS_DOCUMENT.key) && texts.has(SETTINGS_DOCUMENT.key), "it saves no scores and no unlocks, only the changed setting");
    run.world.stop();

    const next = await startSwarm(store);
    expect(next.world.resources.get(SwarmConfig).ship.startLives === shippedLives + 1 && await next.startRun() && next.state.customRun,
        "the saved start lives come back in the next session, and its run is custom too");
    next.world.stop();

    const shippedSettings = {pilotName: SAVED_PILOT, masterVolume: SAVED_MASTER_VOLUME, [LIVES_FIELD]: shippedLives};
    const plain = await startSwarm(new MemorySaveDataStore([[SETTINGS_DOCUMENT.key, saveDocumentText(1, shippedSettings)]]));
    const plainConfig = plain.world.resources.get(SwarmConfig);
    expect(plainConfig.pilotName === SAVED_PILOT && plainConfig.masterVolume === SAVED_MASTER_VOLUME && await plain.startRun() && !plain.state.customRun,
        "a saved pilot name, a saved volume and start lives saved at their shipped value leave the run uncustom");
    const plainStatus = hudRowTexts(plain.world)?.status ?? NO_TEXT;
    expect(!plainStatus.includes(CUSTOM_TEXT), `and the HUD status shows no ${CUSTOM_TEXT} ("${plainStatus}")`);
    plain.endRun(FIRST_SCORE);
    expect(highScoreTable(plain.progress.highScores, HighScoreMode.Solo, NORMAL).length === 1 && plain.text().includes(NEW_HIGH_SCORE) && !plain.text().includes(CUSTOM_RUN_NOTE),
        "its score is recorded and marked as usual");
    plain.world.stop();
}

function shownStats(run: ProgressRun): string {
    run.step(HUD_FIT_FRAMES);
    return hudRowTexts(run.world)?.stats ?? NO_TEXT;
}

async function checkFpsToggle(): Promise<void> {
    log("--- the HUD shows the frame rate only while the show fps setting is on");
    const store = new MemorySaveDataStore();
    const run = await startSwarm(store);
    const config = run.world.resources.get(SwarmConfig);
    expect(await run.startRun(), "a run starts");
    const plainStats = shownStats(run);
    expect(!config.showFps && plainStats.startsWith(ENEMIES_TEXT) && !plainStats.includes(FPS_TEXT), `by default the HUD shows the enemy count and no frame rate ("${plainStats}")`);
    run.tap(Key.Escape);
    run.tap(Key.O);
    const toggle = settingValue(run.world, SHOW_FPS_FIELD);
    expect(press(run, toggle) && config.showFps, `the show fps toggle in the paused game's settings turns it on (${config.showFps})`);
    closeSettings(run);
    run.tap(Key.Escape);
    const fpsStats = shownStats(run);
    expect(run.state.phase === SwarmPhase.Playing && !run.state.paused && fpsStats.includes(FPS_TEXT), `back in play the HUD shows the frame rate beside the enemies ("${fpsStats}")`);
    expect((await savedTexts(run, store)).get(SETTINGS_DOCUMENT.key)?.includes(SHOW_FPS_FIELD) === true, "the show fps setting is saved with the others");
    run.world.stop();

    const next = await startSwarm(store);
    expect(next.world.resources.get(SwarmConfig).showFps && await next.startRun() && !next.state.customRun, "the next session loads show fps on, and its run is not custom");
    const nextStats = shownStats(next);
    expect(nextStats.includes(FPS_TEXT), `and its HUD shows the frame rate ("${nextStats}")`);
    next.world.stop();
}

async function checkSmallTerminal(): Promise<void> {
    log("--- a full table fits an 80x24 terminal");
    const fullTable = Array.from({length: TABLE_SIZE}, (_, index) => ({score: TOP_SCORE - index * SCORE_STEP, wave: TABLE_SIZE - index, ship: STRIKER, bestCombo: TABLE_SIZE - index, date: "2026-12-01"}));
    const store = new MemorySaveDataStore([[HIGH_SCORES_DOCUMENT.key, saveDocumentText(1, {solo: {[NORMAL]: fullTable}, coop: {}})]]);
    const run = await startSwarm(store, SMALL_TERMINAL_SIZE);
    run.tap(Key.H);
    const title = run.text();
    expect(title.includes("HIGH SCORES   SOLO   NORMAL") && title.includes(`5. ${fullTable[4].score}`) && !title.includes(`${fullTable[5].score}`),
        "at 80x24 the title shows the top 5 of the full table");
    expect(title.includes("press ENTER to start") && title.includes("SETTINGS"), "and its start prompt and settings button stay visible");
    run.tap(Key.H);
    run.tap(Key.H);
    expect(await run.startRun(), "a run starts");
    const config = run.world.resources.get(SwarmConfig);
    run.state.augmentPicks = config.augments.list.map(() => 1);
    const lowScore = fullTable[TABLE_SIZE - 1].score + SCORE_STEP / 2;
    run.endRun(lowScore);
    const lines = run.text().split("\n");
    const newRow = lines.find(line => line.includes(`${TABLE_SIZE}. ${lowScore}`));
    expect(newRow !== undefined && newRow.includes(NEW_HIGH_SCORE) && lines.some(line => line.includes(` 1. ${fullTable[0].score}`)) && !run.text().includes(`${fullTable[4].score}`),
        `the game over table shows the top 4 and the new ${TABLE_SIZE}th place with its rank`);
    expect(run.text().includes("press R to restart"), `the game over screen with every augment and a full table still shows "press R to restart" at 80x24`);
    expect(run.text().includes("RETRY") && run.text().includes("TITLE") && run.text().includes("NEXT UNLOCK  BULWARK") && lines[0].includes(`SCORE ${lowScore}`),
        "with its buttons and the next unlock, below the HUD status row");
    run.world.stop();
}

interface HudRowTexts {
    readonly columns: number;
    readonly status: string;
    readonly tags: string;
    readonly stats: string;
}

function hudRowTexts(world: DebugWorld): HudRowTexts | undefined {
    const query = new EntityQuery(world, [SwarmHud]);
    const hud = query.tryGetSingleton({hud: SwarmHud})?.hud;
    query.dispose();
    if (hud === undefined) return undefined;
    const entities = world.entityManager;
    const [status = NO_TEXT, tags = NO_TEXT] = (entities.getComponent<UiText>(hud.status, UiText)?.text ?? NO_TEXT).split(LINE_SEPARATOR);
    const stats = entities.getComponent<UiText>(hud.stats, UiText)?.text ?? NO_TEXT;
    return {columns: entities.getComponent<UiSize>(hud.hud, UiSize)?.width ?? NO_COLUMNS, status, tags, stats};
}

function hudRowFits(row: HudRowTexts, gapColumns: number, screenLines: readonly string[]): boolean {
    const statsColumns = row.stats === NO_TEXT ? NO_COLUMNS : gapColumns + lineWidthUnits(row.stats, COLUMN_METRICS);
    const statusLine = screenLines.find(line => line.includes(row.status));
    return lineWidthUnits(row.status, COLUMN_METRICS) + statsColumns <= row.columns && lineWidthUnits(row.tags, COLUMN_METRICS) <= row.columns
        && statusLine !== undefined && statusLine.includes(row.stats) && screenLines.some(line => line.includes(row.tags));
}

async function checkSmallTerminalHud(): Promise<void> {
    log("--- the worst-case HUD fits an 80x24 terminal");
    const run = await startSwarm(new MemorySaveDataStore(), SMALL_TERMINAL_SIZE);
    const config = run.world.resources.get(SwarmConfig), hud = config.hud;
    config.pilotName = LONGEST_PILOT_NAME;
    expect(await run.startRun(), "a run starts");
    const state = run.state;
    state.customRun = true;
    state.augmentPicks = config.augments.list.map((_, index) => index >= WORST_CASE_DISTINCT_AUGMENTS ? NOT_PICKED : index % EVERY_OTHER === 0 ? TWO_PICKS : ONE_PICK);
    state.score = WORST_CASE_SCORE;
    state.wave = WORST_CASE_WAVE;
    state.intermissionRemainingMs = config.waves.intermissionMs;
    state.lives = ONE_LIFE;
    let allFit = true, warningSeen = false;
    for (let frame = 0; frame < HUD_FIT_FRAMES && state.phase === SwarmPhase.Playing; frame++) {
        state.combo = WORST_CASE_COMBO;
        state.comboRemainingMs = config.feel.combo.windowMs;
        run.step();
        const row = hudRowTexts(run.world), screenLines = run.text().split(LINE_SEPARATOR);
        if (row === undefined || !hudRowFits(row, hud.statusStatsGapColumns, screenLines)) allFit = false;
        if (row !== undefined && row.status.includes(LAST_LIFE_TEXT) && row.status.includes(LONGEST_PILOT_NAME) && row.status.includes(MAGAZINE_TEXT) && row.status.includes(`${WORST_CASE_COMBO}`)
            && row.status.includes(CUSTOM_TEXT)) warningSeen = true;
    }
    const row = hudRowTexts(run.world);
    expect(state.phase === SwarmPhase.Playing && row !== undefined && row.columns <= SMALL_TERMINAL_SIZE.columns, `the run stays in play with the HUD ${row?.columns} columns wide`);
    expect(allFit, `with combo, magazine, last life and ${WORST_CASE_DISTINCT_AUGMENTS} augments the status, stats and augment lines never overlap or clip ("${row?.status}" | "${row?.stats}")`);
    expect(warningSeen, "the compact status line keeps the pilot, combo, magazine, the custom run mark and the blinking last-life warning");
    expect(row !== undefined && row.tags.endsWith(OVERFLOW_SUFFIX), `the augment line ends with an overflow marker ("${row?.tags}")`);
    run.world.stop();

    const wide = await startSwarm(new MemorySaveDataStore());
    expect(await wide.startRun(), "a run starts on a wide terminal");
    wide.state.augmentPicks = config.augments.list.map((_, index) => index < WIDE_AUGMENTS ? ONE_PICK : NOT_PICKED);
    wide.step(HUD_FIT_FRAMES);
    const wideRow = hudRowTexts(wide.world), firstTag = `${config.augments.list[0].tag} x${ONE_PICK}`;
    expect(wideRow !== undefined && wideRow.status.includes(WIDE_STATUS_TEXT) && wideRow.stats.startsWith(ENEMIES_TEXT) && wideRow.tags.startsWith(firstTag),
        `a wide terminal keeps the full status, enemy count and augment tags ("${wideRow?.status}" | "${wideRow?.stats}" | "${wideRow?.tags}")`);
    wide.world.stop();
}

class FailingWrites extends MemorySaveDataStore {
    public override write(): Promise<void> {
        return Promise.reject(new Error("disk full"));
    }
}

async function checkCorruptSaves(): Promise<void> {
    log("--- corrupt or unwritable save data falls back without crashing");
    const store = new MemorySaveDataStore([
        [HIGH_SCORES_DOCUMENT.key, "{not json"],
        [UNLOCKS_DOCUMENT.key, saveDocumentText(1, {ships: BULWARK})],
        [RUN_OPTIONS_DOCUMENT.key, saveDocumentText(1, {ship: "NOPE", difficulty: HARD})],
        [SETTINGS_DOCUMENT.key, saveDocumentText(1, {"pilotName": "MAV", "ship.startLives": OUT_OF_RANGE_LIVES, "glyphSource": "banana", "no.such.field": 1})],
    ]);
    const warningsBefore = warnings.length;
    const run = await startSwarm(store);
    const config = run.world.resources.get(SwarmConfig);
    const newWarnings = warnings.slice(warningsBefore);
    expect(run.onTitle() && run.text().includes(fullLogoRow(config.hud.logo, FIRST_LOGO_ROW)), "the game opens on its title despite the corrupt save");
    expect(newWarnings.filter(text => text.includes("unreadable")).length === 2 && newWarnings.filter(text => text.includes("ignores the saved setting")).length === 3,
        `each unreadable document and each unusable setting warns once (${newWarnings.length} warnings)`);
    expect(run.progress.unlocks.ships.size === 0 && run.options.ship === 0 && run.options.difficulty === 0,
        "unreadable unlocks start empty, and an unknown ship or a locked difficulty falls back to the defaults");
    const glyphSources: readonly string[] = Object.values(UI_GLYPH_SOURCES);
    expect(config.pilotName === "MAV" && config.ship.startLives !== OUT_OF_RANGE_LIVES && glyphSources.includes(config.glyphSource),
        `valid saved settings apply and unusable ones are dropped (pilot ${config.pilotName}, lives ${config.ship.startLives}, glyphs ${config.glyphSource})`);
    run.tap(Key.O);
    run.step(SETTLE_FRAMES);
    run.tap(Key.Escape);
    expect(await run.startRun(), "a run starts after opening the settings");
    run.endRun(FIRST_SCORE);
    await run.saveData.flush();
    const reopened = await SaveData.open(store);
    expect(highScoreTable(reopened.load(HIGH_SCORES_DOCUMENT), HighScoreMode.Solo, NORMAL)[0]?.score === FIRST_SCORE, "the next score replaces the corrupt table with a readable one");
    run.world.stop();

    const failing = await startSwarm(new FailingWrites());
    expect(await failing.startRun(), "a game whose store cannot be written still starts");
    failing.state.wave = BULWARK_WAVE;
    failing.step();
    failing.endRun(SECOND_SCORE);
    await failing.saveData.flush();
    expect(failing.saveData.failure === "disk full" && failing.text().includes(NEW_HIGH_SCORE) && failing.progress.unlocks.ships.has(BULWARK),
        "when writes fail, unlocks and scores stay in memory and the game over screen still marks the score");
    failing.world.stop();
}

function tipText(config: SwarmConfig, tip: TipConfig): string {
    return formatHudLines(tip.lines, hintValuesFor(config.hud.hints, InputDevice.Keyboard)).join(LINE_SEPARATOR);
}

function crowdShip(world: DebugWorld, config: SwarmConfig, count: number): void {
    const ships = new EntityQuery(world, [Ship, LocalPosition]);
    let shipX = 0, shipY = 0;
    ships.stream({read: {position: LocalPosition}}).forEach(({position}) => {
        shipX = position.x;
        shipY = position.y;
    });
    ships.dispose();
    const prefab = requirePrefab(config.waves.enemies.find(enemy => enemy.name === TIP_SWARMER)?.prefab, TIP_SWARMER_FIELD, SWARM_CONFIG_FILE);
    const ringUnits = config.bomb.radiusUnits * TIP_RING_FRACTION;
    for (let i = 0; i < count; i++) {
        const angle = i * FULL_TURN_RAD / count;
        const position = world.resources.get(PrefabSpawner).spawn(commandBufferOf(world), prefab).rootComponent(LocalPosition);
        position.x = shipX + Math.cos(angle) * ringUnits;
        position.y = shipY + Math.sin(angle) * ringUnits;
    }
}

async function checkFirstRunTips(): Promise<void> {
    log("--- first-run tips show on the first run only");
    const store = new MemorySaveDataStore();
    const run = await startSwarm(store);
    const config = run.world.resources.get(SwarmConfig), tips = config.hud.tips;
    expect(await run.startRun() && run.text().includes(tipText(config, tips.move)) && !run.progress.seenTips,
        `the first run opens with the move tip ("${tipText(config, tips.move)}")`);
    run.state.lives = SAFE_LIVES;
    crowdShip(run.world, config, tips.bombNearbyEnemies + ONE_MORE_ENEMY);
    run.step(SETTLE_FRAMES);
    expect(run.state.bombs > 0 && run.text().includes(tipText(config, tips.bomb)) && !run.text().includes(tipText(config, tips.move)),
        `with a bomb in hand and ${tips.bombNearbyEnemies}+ enemies close, the bomb tip takes over ("${tipText(config, tips.bomb)}")`);
    offerAugments(run.world, run.state);
    run.step(SETTLE_FRAMES);
    expect(run.state.phase === SwarmPhase.Choosing && run.text().includes(tipText(config, tips.augment)), `the first augment choice shows the augment tip ("${tipText(config, tips.augment)}")`);
    run.step(Math.ceil(tips.augment.shownMs / FRAME_MS) + EXTRA_FRAME);
    expect(run.state.phase === SwarmPhase.Choosing && !run.text().includes(tipText(config, tips.augment)), `the tip dismisses itself after ${tips.augment.shownMs} ms`);
    run.endRun(FIRST_SCORE);
    expect(run.progress.seenTips && (await savedTexts(run, store)).has(TIPS_DOCUMENT.key), "the end of the first run marks the tips seen and saves it");
    run.tap(Key.R);
    run.step(START_FRAMES);
    expect(run.state.phase === SwarmPhase.Playing && !run.text().includes(tipText(config, tips.move)), "the next run shows no tips");
    run.world.stop();
    const later = await startSwarm(store);
    expect(await later.startRun() && later.progress.seenTips && !later.text().includes(tipText(config, tips.move)), "a later session on the same save shows no tips");
    later.world.stop();
}

async function main(): Promise<void> {
    await checkFirstRunTips();
    await checkHighScores();
    await checkLockedOptions();
    await checkUnlocks();
    await checkEasy();
    await checkResetProgress();
    await checkCorruptSaves();
    await checkSkippedStartWave();
    await checkCustomRuns();
    await checkFpsToggle();
    await checkSmallTerminal();
    await checkSmallTerminalHud();
    expect(errors.length === 0, `no errors logged${errors.length > 0 ? ": " + errors.join(" | ") : ""}`);
    consoleOverride.removeConsoleEventListener(recorder);
    consoleOverride.addConsoleEventListener(originalConsole);
    if (failures > 0) {
        console.error(`${failures} swarm progress integration failures`);
        process.exit(1);
    }
    log("swarm progress integration test OK");
    process.exit(0);
}

void main();
