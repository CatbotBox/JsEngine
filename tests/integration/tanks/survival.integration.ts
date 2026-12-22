import {App, EntityQuery} from "../../../src/engine/core";
import type {DebugWorld, Entity, World} from "../../../src/engine/core";
import {Input, Key, NO_MODIFIERS} from "../../../src/engine/input";
import {ACTION_NOT_HELD, ActionInput, GhostOwner, NetworkClient} from "../../../src/engine/network";
import {AABBCollider} from "../../../src/engine/physics";
import {MemorySaveDataStore, SaveData, saveDocumentText} from "../../../src/engine/saveData";
import type {SaveDocument} from "../../../src/engine/saveData";
import {TextSprite} from "../../../src/engine/rendering";
import {PrefabSpawner, SceneLoader} from "../../../src/engine/scene";
import {formatHudLines, formatHudText, UiInteractable} from "../../../src/engine/ui";
import {consoleOverride} from "../../../src/engine/debugging";
import {originalConsole} from "../../../src/engine/debugging/originalConsole";
import {MemoryNetwork} from "../../../src/engine/testing/memoryNetwork";
import type {MemoryNetworkConditions} from "../../../src/engine/testing/memoryNetwork";
import {MemoryTerminal} from "../../../src/engine/testing/memoryPlatform";
import {AnsiCellPresenter} from "../../../src/hosts/terminal";
import {TerminalScreen} from "../../support/terminalScreen";
import {startCellsDemo, TANKS_PROJECT} from "../../support/demoProjects";
import {pendingWorkSettled} from "../../support/demoFrameHashScripts";
import {projectPlatform, TanksDriver} from "../../support/tanks/tanksDriver";
import {insertSaveData} from "../../support/tanks/tanksSaves";
import {TankSoundLog} from "../../support/tanks/tankSoundLog";
import {startTanksServer} from "../../support/tanks/tanksServer";
import {coopScoreSlots, showsInOrder} from "../../support/tanks/hudRows";
import {ServerMode, TanksConfig, TanksMode, TanksPhase, TanksRun, TanksRunOptions, TanksState} from "../../../demo/tanks/generated/config";
import type {ArenaConfig, SurvivalConfig} from "../../../demo/tanks/generated/config";
import {ArenaBlocks, NO_BLOCK} from "../../../demo/tanks/scripts/arenaBlocks";
import {Crate, isAlive, NO_PLAYER, Tank} from "../../../demo/tanks/scripts/components";
import {TankBot} from "../../../demo/tanks/scripts/bots/tankBot";
import {ModeChoice} from "../../../demo/tanks/scripts/online/onlineComponents";
import {KillPopup} from "../../../demo/tanks/scripts/fx/killPopups";
import {coopSessionOf, TanksCoopRole, TanksCoopStage} from "../../../demo/tanks/scripts/ui/coop/coopSession";
import {TanksMenuAction, TanksMenuButton} from "../../../demo/tanks/scripts/ui/menu/menuComponents";
import {runRequestsOf} from "../../../demo/tanks/scripts/flow/runTransitions";
import {TITLE_SCENE_FILE} from "../../../demo/tanks/scripts/flow/runPhases";
import {highScoreTableOf} from "../../../demo/tanks/scripts/progress/highScores";
import {TanksProgress} from "../../../demo/tanks/scripts/progress/progress";
import {HIGH_SCORES_DOCUMENT, RUN_OPTIONS_DOCUMENT, SURVIVAL_HIGH_SCORES_DOCUMENT, TIPS_DOCUMENT} from "../../../demo/tanks/scripts/progress/saveDocuments";
import {survivalArenaAt, waveBotCountOf, waveClearPointsOf, waveFieldBotsOf, waveKillMultiplierOf, waveLineupOf} from "../../../demo/tanks/scripts/survival/survivalWaves";

const FRAMES_PER_SECOND = 60;
const FRAME_MS = 1000 / FRAMES_PER_SECOND;
const TERMINAL_SIZE = {columns: 80, rows: 24};
const SETTLE_FRAMES = 5;
const TITLE_FRAMES = 30;
const EXTRA_FRAMES = 2;
const MAX_SCENE_FRAMES = 2 * FRAMES_PER_SECOND;
const MAX_WAVE_FRAMES = 30 * FRAMES_PER_SECOND;
const PAUSE_FRAMES = 3 * FRAMES_PER_SECOND;
const MAX_MENU_PRESSES = 8;
const MAX_LIVES_LOST = 20;
const MAX_ONLINE_TICKS = 10 * FRAMES_PER_SECOND;
const MAX_ONLINE_KILLS = 600;
const NETWORK_SEED = 20261212;
const NETWORK_CONDITIONS: MemoryNetworkConditions = {oneWayLatencyMs: 30, jitterMs: 5, lossFraction: 0, retransmitDelayMs: 0};
const HOSTS_SURVIVAL = true;
const JOINS_ONLY = false;
const TWO_PLAYERS = 2;
const SECOND_PLAYER = 2;
const FOUR_PLAYERS = 4;
const WIDE_PLAYER_KILLS = 999;
const WIDE_BOTS_LEFT = 99;
const WIDE_WAVE_NUMBER = 99;
const WIDE_LIVES = 99;
const WIDE_SCORE = 9_999_999;
const UNREACHED_WAVE_BOTS = 1_000_000;
const NORMAL = 1;
const HARD = 2;
const FIRST_WAVE = 0;
const SECOND_WAVE = 1;
const FIRST_WAVE_NUMBER = 1;
const FIRST_ENTRY = 0;
const FIRST_RANK = 1;
const NONE = 0;
const ONE = 1;
const SOLO_TEAM = 1;
const NO_EXTRA_BOTS = 0;
const HEAVY_STYLE = "heavy";
const LATE_WAVE = 9;
const MIXED_STYLES = 3;
const UNLOCK_WAVE_INDEX = 9;
const TOP_ROW = 0;
const BOTTOM_ROW = TERMINAL_SIZE.rows - 2;
const LINE_BREAK = "\n";
const TOP_LEFT_CORNER = "╔";
const BOTTOM_LEFT_CORNER = "╚";
const PANEL_SIDE = "║";
const BACK_BUTTON = " BACK ";
const RESET_PROGRESS_BUTTON = " RESET PROGRESS ";
const RECORDS_HEADING = "R E C O R D S";
const PAUSE_HEADING = "P A U S E D";
const BATTLE_INTENSE = "musicBattleIntense.wav";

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

type SavedDocument = readonly [Pick<SaveDocument<unknown>, "key" | "version">, unknown];

function storeWith(documents: readonly SavedDocument[]): MemorySaveDataStore {
    return new MemorySaveDataStore(documents.map(([document, data]) => [document.key, saveDocumentText(document.version, data)]));
}

const TIPS_SEEN: SavedDocument = [TIPS_DOCUMENT, {seen: true}];

interface TankView {
    readonly entity: Entity;
    readonly player: number;
    readonly alive: boolean;
    readonly kills: number;
}

function tanksIn(world: World): TankView[] {
    const tanks: TankView[] = [];
    const query = new EntityQuery(world, [Tank]);
    query.stream({read: {tank: Tank}}, {includeEntity: true}).forEach(({entity, tank}) => tanks.push({entity, player: tank.playerNumber, alive: isAlive(tank), kills: tank.kills}));
    query.dispose();
    return tanks;
}

function botsIn(world: World): TankView[] {
    return tanksIn(world).filter(tank => tank.player === NO_PLAYER);
}

function ownTankIn(world: World): TankView | undefined {
    return tanksIn(world).find(tank => tank.player !== NO_PLAYER);
}

function disarmBots(world: World): void {
    const bots: Entity[] = [];
    const query = new EntityQuery(world, [TankBot, ActionInput]);
    query.stream({write: {input: ActionInput}}, {includeEntity: true}).forEach(({entity, input}) => {
        bots.push(entity);
        input.held.fill(ACTION_NOT_HELD);
        input.values.fill(ACTION_NOT_HELD);
    });
    query.dispose();
    for (const bot of bots) world.entityManager.removeComponent(bot, TankBot);
}

function destroyTank(world: World, entity: Entity, respawnTick: number): void {
    const query = new EntityQuery(world, [Tank]);
    query.stream({write: {tank: Tank}}, {includeEntity: true}).forEach(({entity: candidate, tank}) => {
        if (candidate !== entity) return;
        tank.hitPoints = NONE;
        tank.respawnTick = respawnTick;
    });
    query.dispose();
}

function popupTextsIn(world: World): string[] {
    const texts: string[] = [];
    const query = new EntityQuery(world, [KillPopup, TextSprite]);
    query.stream({read: {text: TextSprite}}).forEach(({text}) => texts.push(...text.image));
    query.dispose();
    return texts;
}

function panelRows(rows: readonly string[]): {top: number, bottom: number} {
    return {top: rows.findIndex(row => row.includes(TOP_LEFT_CORNER)), bottom: rows.findIndex(row => row.includes(BOTTOM_LEFT_CORNER))};
}

function restartButtonDisabled(world: World): boolean {
    let disabled = false;
    const query = new EntityQuery(world, [TanksMenuButton, UiInteractable]);
    query.stream({read: {button: TanksMenuButton, interactable: UiInteractable}}).forEach(({button, interactable}) => {
        if (button.action === TanksMenuAction.RestartStage) disabled = interactable.disabled;
    });
    query.dispose();
    return disabled;
}

class SurvivalGame {
    public readonly sounds = new TankSoundLog();

    public constructor(public readonly world: DebugWorld, public readonly driver: TanksDriver, public readonly store: MemorySaveDataStore, public readonly saveData: SaveData) {
    }

    public get config(): TanksConfig {
        return this.driver.config;
    }

    public get survival(): SurvivalConfig {
        return this.config.survival;
    }

    public get progress(): TanksProgress {
        return this.world.resources.get(TanksProgress);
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

    public waveArena(wave: number): ArenaConfig {
        return this.config.arenas[survivalArenaAt(this.survival, wave).arena];
    }

    public async tap(key: Key): Promise<void> {
        this.driver.tap(key);
        await this.driver.step(EXTRA_FRAMES);
    }

    public async focus(action: TanksMenuAction, key: Key): Promise<boolean> {
        for (let press = 0; press < MAX_MENU_PRESSES && this.driver.focusedAction() !== action; press++) await this.tap(key);
        return this.driver.focusedAction() === action;
    }

    public async onWave(wave: number): Promise<boolean> {
        const state = this.driver.state;
        const reached = await this.driver.runUntil(() => state.phase === TanksPhase.Playing && state.survival && state.wave === wave && ownTankIn(this.world) !== undefined
            && this.driver.activeScene() === this.waveArena(wave).scene && botsIn(this.world).length > NONE, Math.round(this.survival.intermissionMs / FRAME_MS) + MAX_SCENE_FRAMES);
        await this.driver.step(SETTLE_FRAMES);
        return reached;
    }

    public async startSurvival(): Promise<boolean> {
        await this.focus(TanksMenuAction.Play, Key.Up);
        this.driver.tap(Key.Enter);
        return this.onWave(FIRST_WAVE);
    }

    public async jumpToWave(wave: number): Promise<boolean> {
        this.driver.state.wave = wave;
        runRequestsOf(this.world).restartStage = true;
        return this.onWave(wave);
    }

    public respawnTick(): number {
        return this.driver.tick() + Math.round(this.config.tank.respawnDelayMs / FRAME_MS);
    }

    public async killBot(entity: Entity): Promise<void> {
        destroyTank(this.world, entity, this.respawnTick());
        this.driver.setPlayerKills((ownTankIn(this.world)?.kills ?? NONE) + ONE);
        await this.driver.step();
    }

    public async clearWave(): Promise<boolean> {
        const state = this.driver.state;
        for (let frame = 0; frame < MAX_WAVE_FRAMES && state.phase !== TanksPhase.StageClear; frame++) {
            const bot = botsIn(this.world).find(each => each.alive);
            if (state.phase === TanksPhase.Playing && bot !== undefined) await this.killBot(bot.entity);
            else await this.driver.step();
        }
        return state.phase === TanksPhase.StageClear;
    }

    public async loseAllLives(): Promise<void> {
        const state = this.driver.state;
        for (let life = 0; life < MAX_LIVES_LOST && state.phase === TanksPhase.Playing && state.lives > NONE; life++) {
            if (!await this.loseLife()) await this.driver.step();
        }
    }

    public async loseLife(): Promise<boolean> {
        const own = ownTankIn(this.world);
        if (own === undefined || !own.alive) return false;
        destroyTank(this.world, own.entity, this.respawnTick());
        await this.driver.step(EXTRA_FRAMES);
        if (this.driver.state.phase !== TanksPhase.Playing) return true;
        const respawned = await this.driver.runUntil(() => ownTankIn(this.world)?.alive === true, Math.round(this.config.tank.respawnDelayMs / FRAME_MS) + MAX_SCENE_FRAMES);
        await this.driver.step(EXTRA_FRAMES);
        return respawned;
    }

    public stop(): void {
        this.world.stop();
    }
}

async function startGame(store: MemorySaveDataStore): Promise<SurvivalGame> {
    const terminal = new MemoryTerminal(TERMINAL_SIZE), world = new App({platform: projectPlatform()}).createDebugWorld();
    const saveData = await insertSaveData(world, store);
    await startCellsDemo(world, new AnsiCellPresenter(terminal), TANKS_PROJECT);
    const driver = new TanksDriver(world, terminal, new TerminalScreen(TERMINAL_SIZE.columns, TERMINAL_SIZE.rows), () => disarmBots(world));
    const game = new SurvivalGame(world, driver, store, saveData);
    game.sounds.install(world);
    await driver.step(TITLE_FRAMES);
    return game;
}

function modeRowText(game: SurvivalGame, run: TanksRun): string {
    const hud = game.survival.hud;
    return formatHudText(hud.modeFormat, {mode: run === TanksRun.Survival ? hud.survivalName : hud.campaignName});
}

async function checkTitleChoosesSurvival(game: SurvivalGame): Promise<void> {
    log("--- the title's MODE row below PLAY chooses SURVIVAL, remembered as a run option");
    const options = game.world.resources.get(TanksRunOptions), title = game.config.hud.title;
    expect(game.text().includes(modeRowText(game, TanksRun.Campaign)) && game.driver.focusedAction() === TanksMenuAction.Play && options.run === TanksRun.Campaign,
        `a fresh title shows "${modeRowText(game, TanksRun.Campaign)}" with PLAY focused`);
    await game.tap(Key.Down);
    const modeFocused = game.driver.focusedAction() === TanksMenuAction.Mode;
    await game.tap(Key.Right);
    await game.saveData.flush();
    const saved = game.store.texts.get(RUN_OPTIONS_DOCUMENT.key) ?? "";
    expect(modeFocused && game.text().includes(modeRowText(game, TanksRun.Survival)) && options.run === TanksRun.Survival && saved.includes(TanksRun.Survival),
        `Down focuses the MODE row and Right switches it to "${modeRowText(game, TanksRun.Survival)}", saved at once`);
    await game.tap(Key.Enter);
    const backToCampaign = options.run === TanksRun.Campaign;
    await game.tap(Key.Left);
    expect(backToCampaign && options.run === TanksRun.Survival, "Enter on the row and Left both step the mode, around the two choices");
    const rows = game.rows(), panel = panelRows(rows);
    const texts = [title.logoLines[FIRST_ENTRY].trim(), "PLAY", modeRowText(game, TanksRun.Survival), "RECORDS", "CO-OP", "SETTINGS", "QUIT", title.recordsPlaceholder,
        game.config.difficulties[NORMAL].description];
    const missing = texts.filter(text => !game.text().includes(text));
    expect(panel.top >= NONE && panel.bottom > panel.top && panel.bottom < TERMINAL_SIZE.rows && missing.length === NONE && rows.every(row => row.length <= TERMINAL_SIZE.columns),
        `the 80x24 title still shows its whole panel with the extra row (missing: ${missing.join(" | ") || "none"})`);
}

async function checkFirstWave(game: SurvivalGame): Promise<void> {
    log("--- PLAY starts wave 1 in the first rotation arena with the lives pool and a wave banner");
    const {driver, survival} = game, state = driver.state, arena = game.waveArena(FIRST_WAVE);
    const started = await game.startSurvival();
    const waveBots = waveBotCountOf(survival, FIRST_WAVE, SOLO_TEAM), fieldBots = waveFieldBotsOf(survival, FIRST_WAVE, NO_EXTRA_BOTS, survivalArenaAt(survival, FIRST_WAVE).botPoints.length);
    const intro = formatHudLines(survival.hud.introLines, {wave: FIRST_WAVE_NUMBER, arena: arena.name, killsToWin: waveBots});
    expect(started && state.lives === survival.startLives && state.waveBots === waveBots && state.score === NONE && driver.countOf(Crate) === arena.cratePoints.length,
        `wave 1 loads ${arena.scene} with ${survival.startLives} lives, ${waveBots} bots to beat and the arena's crates (power-ups on)`);
    expect(intro.every(line => game.text().includes(line)), `the wave banner shows "${intro.join(" / ")}"`);
    expect(botsIn(game.world).length === fieldBots && state.waveDeployed === fieldBots, `${fieldBots} bots take the field at once (${botsIn(game.world).length})`);
    const top = driver.screenRow(TOP_ROW), bottom = driver.screenRow(BOTTOM_ROW);
    const parts = [formatHudText(survival.hud.waveFormat, {wave: FIRST_WAVE_NUMBER}), formatHudText(survival.hud.botsLeftFormat, {bots: waveBots}),
        formatHudText(survival.hud.goalFormat, {lives: survival.startLives, score: NONE}), "[P1 0]"];
    expect(parts.every(part => top.includes(part)) && top.trimEnd().length <= TERMINAL_SIZE.columns, `the 80x24 HUD's top row shows the wave, bots left, lives and score: "${top.trim()}"`);
    expect(bottom.includes(`arena: ${arena.name}`) && bottom.trimEnd().length <= TERMINAL_SIZE.columns, `the bottom row names the arena: "${bottom.trim()}"`);
}

async function checkReinforcements(game: SurvivalGame): Promise<void> {
    log("--- a destroyed bot leaves its wreck, then a reinforcement takes the field");
    const {world, driver, survival} = game, state = driver.state, deployed = state.waveDeployed, onField = botsIn(world).length;
    const victim = botsIn(world)[FIRST_ENTRY].entity;
    await game.killBot(victim);
    await driver.step(SETTLE_FRAMES);
    const wreckStays = world.entityManager.exists(victim) && state.stageKills === ONE && state.score === game.config.scoring.pointsPerKill * waveKillMultiplierOf(survival, FIRST_WAVE);
    const replaced = await driver.runUntil(() => !world.entityManager.exists(victim) && state.waveDeployed === deployed + ONE && botsIn(world).length === onField, MAX_SCENE_FRAMES);
    await driver.step(SETTLE_FRAMES);
    expect(wreckStays && replaced, `the kill scores ${game.config.scoring.pointsPerKill} and the wreck gives way to bot ${deployed + ONE} of ${state.waveBots}`);
    expect(driver.screenRow(TOP_ROW).includes(formatHudText(survival.hud.botsLeftFormat, {bots: state.waveBots - ONE})), "the HUD counts one bot fewer left");
}

async function checkWaveClear(game: SurvivalGame): Promise<void> {
    log("--- clearing every bot of the wave scores its bonus, holds an intermission, then rotates the arena");
    const {driver, survival} = game, state = driver.state, intenseBefore = game.sounds.playsOf(BATTLE_INTENSE).length;
    const cleared = await game.clearWave();
    await driver.step(SETTLE_FRAMES);
    expect(game.sounds.playsOf(BATTLE_INTENSE).length > intenseBefore, `the intense battle track comes in near the wave's end (${BATTLE_INTENSE})`);
    const bonus = waveClearPointsOf(survival, FIRST_WAVE), expected = state.waveBots * game.config.scoring.pointsPerKill * waveKillMultiplierOf(survival, FIRST_WAVE) + bonus;
    const banner = formatHudLines(survival.hud.clearLines, {wave: FIRST_WAVE_NUMBER, clearPoints: bonus});
    expect(cleared && state.clearPoints === bonus && state.score === expected && banner.every(line => game.text().includes(line)) && !game.text().includes(survival.hud.extraLifeLine),
        `WAVE 1 CLEAR shows "${banner.join(" / ")}" and the score is the kills plus the bonus (${state.score} = ${expected})`);
    await driver.step(Math.round(survival.intermissionMs / FRAME_MS) - SETTLE_FRAMES - SETTLE_FRAMES);
    const held = state.phase === TanksPhase.StageClear;
    const next = await game.onWave(SECOND_WAVE), arena = game.waveArena(SECOND_WAVE);
    expect(held && next && arena.name !== game.waveArena(FIRST_WAVE).name && state.waveBots === waveBotCountOf(survival, SECOND_WAVE, SOLO_TEAM) && state.stageKills === NONE,
        `the intermission lasts ${survival.intermissionMs} ms, then wave 2 loads the next arena, ${arena.name}`);
    expect(driver.screenRow(TOP_ROW).includes(formatHudText(survival.hud.waveFormat, {wave: SECOND_WAVE + FIRST_WAVE_NUMBER})), "the HUD shows WAVE 2");
    const before = state.score;
    await game.killBot(botsIn(game.world).find(bot => bot.alive)!.entity);
    await driver.step(EXTRA_FRAMES);
    const multiplier = waveKillMultiplierOf(survival, SECOND_WAVE), popup = formatHudText(game.config.feel.killPopup.format, {points: state.score - before});
    expect(state.score - before === game.config.scoring.pointsPerKill * multiplier && popupTextsIn(game.world).includes(popup),
        `a wave 2 kill is worth ${multiplier}x and its popup says so (${state.score - before} points, popups ${popupTextsIn(game.world).join(" | ")})`);
}

async function checkLivesLostAndGained(game: SurvivalGame): Promise<void> {
    log("--- dying costs a life, and every few waves a clear gives one back");
    const {driver, survival} = game, state = driver.state, lives = state.lives;
    const respawned = await game.loseLife();
    await driver.step(SETTLE_FRAMES);
    expect(respawned && state.lives === lives - ONE && state.phase === TanksPhase.Playing && driver.screenRow(TOP_ROW).includes(formatHudText(survival.hud.goalFormat, {lives: lives - ONE, score: state.score})),
        `a destroyed tank respawns and the HUD drops to ${lives - ONE} lives`);
    const lifeWave = survival.extraLifeEveryWaves - FIRST_WAVE_NUMBER;
    const jumped = await game.jumpToWave(lifeWave), livesBefore = state.lives;
    const cleared = await game.clearWave();
    await driver.step(SETTLE_FRAMES);
    expect(jumped && cleared && state.gainedLives === ONE && state.lives === livesBefore + ONE && game.text().includes(survival.hud.extraLifeLine),
        `clearing wave ${survival.extraLifeEveryWaves} adds a life with a "${survival.hud.extraLifeLine}" banner (${livesBefore} -> ${state.lives})`);
    expect(await game.onWave(lifeWave + ONE) && state.lives === livesBefore + ONE && state.gainedLives === NONE, "the extra life carries into the next wave");
}

async function checkPauseDuringWave(game: SurvivalGame): Promise<void> {
    log("--- the pause freezes the wave: no wreck clears and no reinforcement deploys");
    const {world, driver, survival} = game, state = driver.state, victim = botsIn(world).find(bot => bot.alive)!.entity;
    await game.killBot(victim);
    driver.tap(Key.Escape);
    await driver.step(EXTRA_FRAMES);
    const deployed = state.waveDeployed, tick = driver.tick();
    await driver.step(PAUSE_FRAMES);
    const note = formatHudText(survival.hud.pausedNoteFormat, {wave: state.wave + FIRST_WAVE_NUMBER, lives: state.lives, arena: game.waveArena(state.wave).name});
    expect(state.paused && game.text().includes(PAUSE_HEADING) && game.text().includes(note) && world.entityManager.exists(victim) && state.waveDeployed === deployed && driver.tick() === tick,
        `${PAUSE_FRAMES} paused frames keep the wreck and the deploy count, and the menu notes "${note}"`);
    expect(restartButtonDisabled(world), "RESTART STAGE is disabled in survival");
    driver.tap(Key.Escape);
    const resumed = await driver.runUntil(() => !world.entityManager.exists(victim) && state.waveDeployed > deployed, MAX_SCENE_FRAMES);
    expect(!state.paused && resumed, "after the pause the wreck clears and the next bot deploys");
}

async function checkStyleMix(game: SurvivalGame): Promise<void> {
    log("--- later waves mix the styles and bring heavy tanks");
    const {config, survival} = game, heavy = config.bot.styles.findIndex(style => style.name === HEAVY_STYLE);
    const early = waveLineupOf(survival, FIRST_WAVE, waveBotCountOf(survival, FIRST_WAVE, SOLO_TEAM), []);
    const late = waveLineupOf(survival, LATE_WAVE, waveBotCountOf(survival, LATE_WAVE, SOLO_TEAM), []);
    expect(!early.includes(heavy) && late.includes(heavy) && new Set(late).size > MIXED_STYLES && late.length === waveBotCountOf(survival, LATE_WAVE, SOLO_TEAM),
        `wave 1 fields ${early.length} bots without a heavy, wave ${LATE_WAVE + FIRST_WAVE_NUMBER} ${late.length} bots of ${new Set(late).size} styles with heavies`);
    expect(waveBotCountOf(survival, LATE_WAVE, SOLO_TEAM) > waveBotCountOf(survival, FIRST_WAVE, SOLO_TEAM), "the waves grow");
}

async function checkSpawnPointsFit(game: SurvivalGame): Promise<void> {
    log("--- every survival bot point fits a heavy tank clear of walls and crates");
    const {world, survival} = game, heavyKind = game.config.tankKinds[game.config.bot.styles.find(style => style.name === HEAVY_STYLE)!.kind];
    const heavyCollider = heavyKind.prefab === undefined ? undefined : world.resources.get(PrefabSpawner).templateOf(heavyKind.prefab).rootComponentDefaults(AABBCollider);
    const heavyHalf = Math.max(heavyCollider?.halfExtentX ?? NONE, heavyCollider?.halfExtentY ?? NONE), crateHalf = crateHalfExtentIn(world);
    expect(heavyHalf > NONE, `the heavy prefab has a collider (half extent ${heavyHalf})`);
    const blocked: string[] = [];
    for (let wave = FIRST_WAVE; wave < survival.arenas.length * survival.wavesPerArena; wave += survival.wavesPerArena) {
        const loaded = await game.jumpToWave(wave), arena = game.waveArena(wave), blocks = world.resources.get(ArenaBlocks);
        if (!loaded) blocked.push(`${arena.name} did not load`);
        for (const point of survivalArenaAt(survival, wave).botPoints) {
            const onWall = blocks.blockOverlapping(point.xUnits, point.yUnits, heavyHalf, heavyHalf) !== NO_BLOCK;
            const onCrate = arena.cratePoints.some(crate => Math.abs(crate.xUnits - point.xUnits) < heavyHalf + crateHalf && Math.abs(crate.yUnits - point.yUnits) < heavyHalf + crateHalf);
            if (onWall || onCrate) blocked.push(`${arena.name} (${point.xUnits}, ${point.yUnits})`);
        }
    }
    expect(blocked.length === NONE, `all ${survival.arenas.length} rotation arenas load and their points are clear (blocked: ${blocked.join(", ") || "none"})`);
}

function crateHalfExtentIn(world: World): number {
    let half = NONE;
    const query = new EntityQuery(world, [Crate, AABBCollider]);
    query.stream({read: {collider: AABBCollider}}).forEach(({collider}) => {
        half = Math.max(half, collider.halfExtentX, collider.halfExtentY);
    });
    query.dispose();
    return half;
}

async function checkGameOverAndRecord(game: SurvivalGame): Promise<number> {
    log("--- losing the last life ends the run: GAME OVER with the wave and score, a survival record and an unlock");
    const {driver, survival} = game, state = driver.state;
    const jumped = await game.jumpToWave(UNLOCK_WAVE_INDEX);
    await game.killBot(botsIn(game.world).find(bot => bot.alive)!.entity);
    await game.loseAllLives();
    const over = await driver.runUntil(() => state.phase === TanksPhase.GameOver && driver.menuShows(TanksMenuAction.Retry), MAX_SCENE_FRAMES);
    await driver.step(SETTLE_FRAMES);
    const wave = UNLOCK_WAVE_INDEX + FIRST_WAVE_NUMBER, arena = game.waveArena(UNLOCK_WAVE_INDEX);
    const lines = formatHudLines(survival.hud.gameOver.lines, {wave, arena: arena.name, kills: state.kills, score: state.score});
    expect(jumped && over && state.lives === NONE && game.text().includes(survival.hud.gameOver.heading) && lines.every(line => game.text().includes(line)),
        `the run ends on "${survival.hud.gameOver.heading}" with "${lines.join(" / ")}"`);
    const table = highScoreTableOf(game.progress.survivalHighScores, game.config.difficulties[NORMAL].name), entry = table[FIRST_ENTRY];
    const record = formatHudText(game.config.records.newSurvivalRecordFormat, {rank: FIRST_RANK, difficulty: game.config.difficulties[NORMAL].name});
    expect(table.length === ONE && entry.score === state.score && entry.stage === wave && entry.kills === state.kills && game.text().includes(record),
        `the NORMAL survival table holds the run with wave ${wave} and the results show "${record}"`);
    const hard = game.config.difficulties[HARD].name, unlocked = formatHudText(game.config.records.unlockedFormat, {difficulty: hard});
    expect(game.progress.unlocks.difficulties.has(hard) && game.text().includes(unlocked), `reaching wave ${game.config.difficulties[HARD].unlock.reachWave} on NORMAL announces "${unlocked}"`);
    await game.saveData.flush();
    expect(game.store.texts.has(SURVIVAL_HIGH_SCORES_DOCUMENT.key) && !game.store.texts.has(HIGH_SCORES_DOCUMENT.key)
        && highScoreTableOf(game.progress.highScores, game.config.difficulties[NORMAL].name).length === NONE, "the record is saved in its own document and the solo table stays empty");
    return state.score;
}

async function checkRetry(game: SurvivalGame): Promise<void> {
    log("--- RETRY starts a fresh survival run");
    const {driver, survival} = game, state = driver.state;
    driver.tap(Key.Enter);
    const retried = await game.onWave(FIRST_WAVE);
    expect(retried && state.survival && state.lives === survival.startLives && state.score === NONE && state.kills === NONE, "RETRY is back on wave 1 with full lives and no score");
    driver.tap(Key.Escape);
    await driver.step(SETTLE_FRAMES);
    await game.focus(TanksMenuAction.QuitToTitle, Key.Down);
    driver.tap(Key.Enter);
    await driver.runUntil(() => state.phase === TanksPhase.Title && driver.activeScene() === TITLE_SCENE_FILE, MAX_SCENE_FRAMES);
}

async function checkRecordsPersist(store: MemorySaveDataStore, score: number): Promise<void> {
    log("--- the survival record and mode survive a restart; RECORDS pages SOLO, CO-OP and SURVIVAL");
    const game = await startGame(store), wave = UNLOCK_WAVE_INDEX + FIRST_WAVE_NUMBER, survival = game.survival;
    const best = formatHudText(survival.hud.bestRunFormat, {score, wave});
    expect(game.text().includes(modeRowText(game, TanksRun.Survival)) && game.text().includes(best), `the title remembers SURVIVAL and shows "${best}"`);
    const opened = await game.focus(TanksMenuAction.Records, Key.Down);
    await game.tap(Key.Enter);
    await game.driver.step(SETTLE_FRAMES);
    const records = game.config.records, normal = game.config.difficulties[NORMAL].name;
    expect(opened && game.text().includes(RECORDS_HEADING) && game.text().includes(records.emptyText) && game.text().includes(records.coopTableButton), "RECORDS opens on the empty solo table");
    await game.focus(TanksMenuAction.RecordsTable, Key.Down);
    await game.tap(Key.Enter);
    const coopShown = game.text().includes(formatHudText(records.coopDifficultyFormat, {difficulty: normal})) && game.text().includes(records.survivalTableButton);
    await game.tap(Key.Enter);
    await game.driver.step(SETTLE_FRAMES);
    const row = game.rowWith(`${FIRST_RANK}.`), rows = game.rows(), panel = panelRows(rows);
    expect(coopShown && game.text().includes(formatHudText(records.survivalDifficultyFormat, {difficulty: normal})) && game.text().includes(records.columns.wave)
        && row.includes(String(score)) && row.includes(` ${wave} `) && game.text().includes(records.coopSurvivalTableButton),
    `the table switch steps from CO-OP to SURVIVAL, which lists the run with its wave ("${row.trim()}")`);
    expect(recordsFit(game, records.coopSurvivalTableButton), "the survival records fit 80x24 with all three buttons inside the border");
    await game.tap(Key.Enter);
    await game.driver.step(SETTLE_FRAMES);
    expect(game.text().includes(formatHudText(records.coopSurvivalDifficultyFormat, {difficulty: normal})) && game.text().includes(records.columns.wave) && game.text().includes(records.emptyText)
        && recordsFit(game, records.soloTableButton), "CO-OP SURVIVAL comes next: an empty table by wave, fitting 80x24 with all three buttons inside the border");
    await game.tap(Key.Enter);
    expect(game.text().includes(formatHudText(records.difficultyFormat, {difficulty: normal})) && !game.text().includes("SURVIVAL  <"), "and on to SOLO again");
    game.stop();
}

function recordsFit(game: SurvivalGame, tableButton: string): boolean {
    const rows = game.rows(), panel = panelRows(rows), buttons = game.rowWith(RESET_PROGRESS_BUTTON);
    const left = buttons.indexOf(PANEL_SIDE), right = buttons.lastIndexOf(PANEL_SIDE);
    const inside = [BACK_BUTTON, tableButton, RESET_PROGRESS_BUTTON].every(label => buttons.indexOf(label) > left && buttons.indexOf(label) + label.length <= right);
    return panel.top >= NONE && panel.bottom > panel.top && panel.bottom < TERMINAL_SIZE.rows && rows.every(each => each.length <= TERMINAL_SIZE.columns) && inside;
}

class OnlineClient {
    private readonly screen = new TerminalScreen(TERMINAL_SIZE.columns, TERMINAL_SIZE.rows);

    public constructor(public readonly world: DebugWorld, public readonly client: NetworkClient, private readonly terminal: MemoryTerminal) {
    }

    public get state(): TanksState {
        return this.world.resources.get(TanksState);
    }

    public afterStep(): void {
        this.screen.write(this.terminal.text());
        this.terminal.clear();
    }

    public text(): string {
        return this.screen.text();
    }

    public topRow(): string {
        return this.text().split(LINE_BREAK)[TOP_ROW] ?? "";
    }

    public tap(key: Key): void {
        const input = this.world.resources.getOrCreate(Input);
        input.enqueue({type: "keyDown", key, repeat: false, ...NO_MODIFIERS});
        input.enqueue({type: "keyUp", key, ...NO_MODIFIERS});
    }
}

class OnlineRig {
    public readonly clients: OnlineClient[] = [];

    public constructor(private readonly network: MemoryNetwork, public readonly server: World, private readonly url: string) {
    }

    public get serverState(): TanksState {
        return this.server.resources.get(TanksState);
    }

    public async join(hostsSurvivalRun: boolean): Promise<OnlineClient> {
        const world = new App({platform: projectPlatform()}).createDebugWorld();
        const client = world.resources.insert(new NetworkClient(this.network.clientTransport, this.network.now)), terminal = new MemoryTerminal(TERMINAL_SIZE);
        await insertSaveData(world);
        await startCellsDemo(world, new AnsiCellPresenter(terminal), TANKS_PROJECT);
        if (hostsSurvivalRun) {
            const session = coopSessionOf(world);
            session.stage = TanksCoopStage.Connecting;
            session.role = TanksCoopRole.Hosting;
            session.hostMode = ModeChoice.Survival;
        }
        const joined = new OnlineClient(world, client, terminal);
        this.clients.push(joined);
        client.connect(this.url);
        return joined;
    }

    public async run(ticks: number): Promise<void> {
        for (let tick = 0; tick < ticks; tick++) {
            this.network.advance(FRAME_MS);
            this.server.step(FRAME_MS);
            disarmBots(this.server);
            for (const client of this.clients) client.world.step(FRAME_MS);
            await pendingWorkSettled();
            for (const client of this.clients) client.afterStep();
        }
    }

    public async runUntil(done: () => boolean, maxTicks: number = MAX_ONLINE_TICKS): Promise<boolean> {
        for (let tick = 0; tick < maxTicks; tick++) {
            if (done()) return true;
            await this.run(ONE);
        }
        return done();
    }

    public respawnTick(): number {
        return this.server.time.tickCount + Math.round(this.server.resources.get(TanksConfig).tank.respawnDelayMs / FRAME_MS);
    }

    public async killBot(): Promise<boolean> {
        const bot = botsIn(this.server).find(each => each.alive), shooter = ownTankIn(this.server);
        if (bot === undefined || shooter === undefined) return false;
        destroyTank(this.server, bot.entity, this.respawnTick());
        setTankKills(this.server, shooter.entity, shooter.kills + ONE);
        await this.run(ONE);
        return true;
    }

    public stop(): void {
        for (const client of this.clients) client.world.stop();
        this.server.stop();
    }
}

function setTankKills(world: World, entity: Entity, kills: number): void {
    const query = new EntityQuery(world, [Tank]);
    query.stream({write: {tank: Tank}}, {includeEntity: true}).forEach(({entity: candidate, tank}) => {
        if (candidate === entity) tank.kills = kills;
    });
    query.dispose();
}

function playerTanksIn(world: World): TankView[] {
    return tanksIn(world).filter(tank => tank.player !== NO_PLAYER);
}

async function checkOnlineSurvival(): Promise<void> {
    log("--- online: a host's SURVIVAL choice runs co-op survival with a shared lives pool");
    const network = new MemoryNetwork({seed: NETWORK_SEED, conditions: NETWORK_CONDITIONS});
    const server = await startTanksServer(network, ServerMode.Coop), rig = new OnlineRig(network, server.world, server.url);
    const config = server.world.resources.get(TanksConfig), survival = config.survival, state = rig.serverState;
    const host = await rig.join(HOSTS_SURVIVAL), friend = await rig.join(JOINS_ONLY), players = [host, friend];
    const started = await rig.runUntil(() => state.survival && state.phase === TanksPhase.Playing && state.teamSize === TWO_PLAYERS && playerTanksIn(server.world).length === TWO_PLAYERS
        && players.every(client => client.state.survival && client.state.mode === TanksMode.Coop && client.state.phase === TanksPhase.Playing && client.topRow().includes(formatHudText(survival.hud.waveFormat, {wave: FIRST_WAVE_NUMBER}))));
    await rig.run(SETTLE_FRAMES);
    const teamBots = waveBotCountOf(survival, FIRST_WAVE, ONE + config.coop.killsToWinPerExtraPlayer);
    const fieldBots = waveFieldBotsOf(survival, FIRST_WAVE, config.coop.extraBotsPerPlayer, survivalArenaAt(survival, FIRST_WAVE).botPoints.length);
    expect(started && state.waveBots === teamBots && botsIn(server.world).length === fieldBots,
        `the host's survival choice starts wave 1 for two players: ${teamBots} bots, ${fieldBots} at once (${botsIn(server.world).length})`);
    expect(players.every(client => client.topRow().includes(formatHudText(survival.hud.botsLeftFormat, {bots: teamBots})) && client.topRow().includes(formatHudText(survival.hud.goalFormat, {lives: survival.startLives, score: NONE}))),
        `both players' HUDs show the bots left and the team's ${survival.startLives} lives: "${host.topRow().trim()}"`);
    const friendTank = playerTanksIn(server.world).find(tank => tank.player === SECOND_PLAYER)!;
    destroyTank(server.world, friendTank.entity, rig.respawnTick());
    const shared = await rig.runUntil(() => state.lives === survival.startLives - ONE && players.every(client => client.state.lives === survival.startLives - ONE
        && client.topRow().includes(formatHudText(survival.hud.goalFormat, {lives: survival.startLives - ONE, score: state.score}))));
    expect(shared, "the friend's death costs the team a life on both screens");
    for (let kill = 0; kill < MAX_ONLINE_KILLS && state.phase === TanksPhase.Playing; kill++) {
        if (!await rig.killBot()) await rig.run(ONE);
    }
    const banner = formatHudLines(survival.hud.clearLines, {wave: FIRST_WAVE_NUMBER, clearPoints: waveClearPointsOf(survival, FIRST_WAVE)});
    const cleared = await rig.runUntil(() => players.every(client => client.state.phase === TanksPhase.StageClear && banner.every(line => client.text().includes(line))));
    expect(cleared, `clearing the wave shows "${banner.join(" / ")}" to both players`);
    const secondArena = config.arenas[survivalArenaAt(survival, SECOND_WAVE).arena];
    const next = await rig.runUntil(() => players.every(client => client.state.wave === SECOND_WAVE && client.state.phase === TanksPhase.Playing
        && client.world.resources.get(SceneLoader).active()?.path === secondArena.scene));
    expect(next, `after the intermission both players move on to wave 2 in ${secondArena.name}`);
    for (let death = 0; death < MAX_LIVES_LOST && state.phase === TanksPhase.Playing; death++) {
        const alive = playerTanksIn(server.world).find(tank => tank.alive);
        if (alive !== undefined) destroyTank(server.world, alive.entity, rig.respawnTick());
        await rig.run(SETTLE_FRAMES);
    }
    const heading = survival.hud.gameOver.heading;
    const over = await rig.runUntil(() => state.phase === TanksPhase.GameOver && players.every(client => client.state.phase === TanksPhase.GameOver && client.text().includes(heading)));
    expect(over && state.lives === NONE, `the team's last life ends the run with "${heading}" on both screens`);
    await rig.run(SETTLE_FRAMES);
    expect(players.every(client => [...client.world.resources.get(TanksProgress).survivalHighScores.values()].every(table => table.length === NONE)), "co-op survival writes no solo survival records");
    const reachedWave = SECOND_WAVE + FIRST_WAVE_NUMBER;
    expect(players.every(client => {
        const entry = highScoreTableOf(client.world.resources.get(TanksProgress).coopSurvivalHighScores, config.difficulties[client.state.difficulty].name)[FIRST_ENTRY];
        return entry !== undefined && entry.score === state.score && entry.stage === reachedWave;
    }), `each player keeps the team's run in its co-op survival table: ${state.score} points, wave ${reachedWave}`);
    friend.tap(Key.Enter);
    const retried = await rig.runUntil(() => state.phase === TanksPhase.Playing && state.survival && state.wave === FIRST_WAVE && state.lives === survival.startLives
        && players.every(client => client.state.phase === TanksPhase.Playing && client.state.survival && client.state.wave === FIRST_WAVE));
    expect(retried, "one player's RETRY restarts co-op survival at wave 1 for everyone");
    rig.stop();
}

function ownPlayerOf(client: OnlineClient): number {
    let player = NO_PLAYER;
    const query = new EntityQuery(client.world, [Tank, GhostOwner]);
    query.stream({read: {tank: Tank, owner: GhostOwner}}).forEach(({tank, owner}) => {
        if (owner.connectionId === client.client.connectionId && tank.playerNumber !== NO_PLAYER) player = tank.playerNumber;
    });
    query.dispose();
    return player;
}

async function checkFourPlayerHud(): Promise<void> {
    log("--- four players' co-op survival HUD top row fits 80 columns with large scores");
    const network = new MemoryNetwork({seed: NETWORK_SEED, conditions: NETWORK_CONDITIONS});
    const server = await startTanksServer(network, ServerMode.Coop), rig = new OnlineRig(network, server.world, server.url), state = rig.serverState;
    const players = [await rig.join(HOSTS_SURVIVAL)];
    while (players.length < FOUR_PLAYERS) players.push(await rig.join(JOINS_ONLY));
    const started = await rig.runUntil(() => state.survival && state.phase === TanksPhase.Playing
        && players.every(client => client.state.survival && client.state.phase === TanksPhase.Playing && ownPlayerOf(client) !== NO_PLAYER));
    state.teamSize = FOUR_PLAYERS;
    state.waveBots = state.waveDeployed = UNREACHED_WAVE_BOTS;
    for (const tank of tanksIn(server.world).filter(each => each.player !== NO_PLAYER)) setTankKills(server.world, tank.entity, WIDE_PLAYER_KILLS);
    await rig.runUntil(() => state.stageKills === FOUR_PLAYERS * WIDE_PLAYER_KILLS);
    state.waveBots = state.waveDeployed = state.stageKills + WIDE_BOTS_LEFT;
    state.wave = WIDE_WAVE_NUMBER - FIRST_WAVE_NUMBER;
    state.lives = WIDE_LIVES;
    state.score = WIDE_SCORE;
    const config = server.world.resources.get(TanksConfig), hud = config.survival.hud;
    const stage = formatHudText(hud.waveFormat, {wave: WIDE_WAVE_NUMBER}), bots = formatHudText(hud.botsLeftFormat, {bots: WIDE_BOTS_LEFT});
    const goal = formatHudText(hud.goalFormat, {lives: WIDE_LIVES, score: WIDE_SCORE});
    const partsOf = (client: OnlineClient) => [stage, ...coopScoreSlots(config, FOUR_PLAYERS, ownPlayerOf(client), WIDE_PLAYER_KILLS), bots, goal];
    const shown = await rig.runUntil(() => players.every(client => showsInOrder(client.topRow(), partsOf(client))));
    expect(started && shown, `every player's 80-column top row shows the wave, four score slots, the bots left and the team's lives and score: "${players[FIRST_ENTRY].topRow().trim()}"`);
    rig.stop();
}

async function main(): Promise<void> {
    const store = storeWith([TIPS_SEEN]);
    const game = await startGame(store);
    await checkTitleChoosesSurvival(game);
    await checkFirstWave(game);
    await checkReinforcements(game);
    await checkWaveClear(game);
    await checkLivesLostAndGained(game);
    await checkPauseDuringWave(game);
    await checkStyleMix(game);
    await checkSpawnPointsFit(game);
    const score = await checkGameOverAndRecord(game);
    await checkRetry(game);
    await game.saveData.flush();
    game.stop();
    await checkRecordsPersist(store, score);
    await checkOnlineSurvival();
    await checkFourPlayerHud();
    expect(errors.length === 0, `no errors logged${errors.length > 0 ? ": " + errors.join(" | ") : ""}`);
    consoleOverride.removeConsoleEventListener(recorder);
    if (failures > 0) {
        console.error(`${failures} tanks survival integration failures`);
        process.exit(1);
    }
    log("tanks survival integration test OK");
    process.exit(0);
}

void main();
