import {App, commandBufferOf, EntityQuery} from "../../../src/engine/core";
import type {Component, ComponentCtor, DebugWorld, Entity} from "../../../src/engine/core";
import {GamepadButton, Key} from "../../../src/engine/input";
import {MemorySaveDataStore, saveDocumentText} from "../../../src/engine/saveData";
import type {SaveData, SaveDocument} from "../../../src/engine/saveData";
import {LocalPosition} from "../../../src/engine/translation";
import {consoleOverride} from "../../../src/engine/debugging";
import {originalConsole} from "../../../src/engine/debugging/originalConsole";
import {MemoryTerminal} from "../../../src/engine/testing/memoryPlatform";
import {AnsiCellPresenter} from "../../../src/hosts/terminal";
import {startCellsDemo, TANKS_PROJECT} from "../../support/demoProjects";
import {TerminalScreen} from "../../support/terminalScreen";
import {projectPlatform, TanksDriver} from "../../support/tanks/tanksDriver";
import {BACK_SOUND, CONFIRM_SOUND, MenuSoundTracker} from "../../support/tanks/menuSoundTracker";
import {TankSoundLog} from "../../support/tanks/tankSoundLog";
import {insertSaveData} from "../../support/tanks/tanksSaves";
import {TanksPhase} from "../../../demo/tanks/generated/config";
import {Crate, NO_PLAYER, PLAYERS_TEAM, Shell, Tank, UNPROTECTED} from "../../../demo/tanks/scripts/components";
import {dropPickup} from "../../../demo/tanks/scripts/powerUps/pickupDrops";
import {lifetimeStatsOf, noLifetimeStats} from "../../../demo/tanks/scripts/progress/lifetimeStats";
import type {LifetimeStats} from "../../../demo/tanks/scripts/progress/lifetimeStats";
import {TanksProgress} from "../../../demo/tanks/scripts/progress/progress";
import {resetTanksProgress} from "../../../demo/tanks/scripts/progress/progressLoading";
import {STATS_DOCUMENT, TIPS_DOCUMENT} from "../../../demo/tanks/scripts/progress/saveDocuments";
import {TanksMenuAction} from "../../../demo/tanks/scripts/ui/menu/menuComponents";

const FRAMES_PER_SECOND = 60;
const TERMINAL_SIZE = {columns: 80, rows: 24};
const SETTLE_FRAMES = 5;
const TITLE_FRAMES = 30;
const ATTRACT_FRAMES = 10 * FRAMES_PER_SECOND;
const MAX_SCENE_FRAMES = 2 * FRAMES_PER_SECOND;
const STAGE_CLEAR_FRAMES = 6 * FRAMES_PER_SECOND;
const SHELL_FRAMES = 40;
const RESPAWN_FRAMES = 4 * FRAMES_PER_SECOND;
const BOT_FIRE_FRAMES = 20 * FRAMES_PER_SECOND;
const PAUSE_FRAMES = 2 * FRAMES_PER_SECOND;
const MAX_MENU_PRESSES = 9;
const TARGET_DISTANCE_UNITS = 9;
const ONE_HIT_POINT = 1;
const FIRST_PICKUP_KIND = 1;
const PICKUP_SERIAL = 900;
const STAGE_KILLS = 3;
const WAVE_FOUR = 3;
const STATS_HEADING = "S T A T S";
const SAVED_STATS: LifetimeStats = {
    tanksDestroyed: 1234, tanksLost: 321, shotsFired: 4000, shotsHit: 1000, cratesBroken: 77, powerUpsCollected: 66, stagesCleared: 55, bestSurvivalWave: 12, playedMs: 7_500_000,
};

type SavedDocument = readonly [Pick<SaveDocument<unknown>, "key" | "version">, unknown];

const TIPS_SEEN: SavedDocument = [TIPS_DOCUMENT, {seen: true}];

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

function storeWith(...documents: readonly SavedDocument[]): MemorySaveDataStore {
    return new MemorySaveDataStore(documents.map(([document, data]) => [document.key, saveDocumentText(document.version, data)]));
}

class StatsGame {
    private readonly log = new TankSoundLog();
    public readonly sounds = new MenuSoundTracker(this.log);

    public constructor(public readonly world: DebugWorld, public readonly driver: TanksDriver, public readonly saveData: SaveData) {
        this.log.install(world);
    }

    public get stats(): LifetimeStats {
        return this.world.resources.get(TanksProgress).stats;
    }

    public text(): string {
        return this.driver.screenText();
    }

    public async tap(key: Key): Promise<void> {
        this.driver.tap(key);
        await this.driver.step(SETTLE_FRAMES);
    }

    public async focus(action: TanksMenuAction): Promise<boolean> {
        for (let press = 0; press < MAX_MENU_PRESSES && this.driver.focusedAction() !== action; press++) await this.tap(Key.Down);
        return this.driver.focusedAction() === action;
    }

    public async openStats(): Promise<boolean> {
        await this.focus(TanksMenuAction.Records);
        await this.tap(Key.Enter);
        await this.focus(TanksMenuAction.Stats);
        this.sounds.takeHeard();
        await this.tap(Key.Enter);
        return this.text().includes(STATS_HEADING);
    }

    public shows(label: string, value: string): boolean {
        return new RegExp(`${label} +${value} `).test(this.text());
    }

    public async play(): Promise<void> {
        await this.focus(TanksMenuAction.Play);
        this.driver.tap(Key.Enter);
        await this.driver.runUntil(() => this.driver.state.phase === TanksPhase.Playing && this.driver.ownTank() !== undefined, MAX_SCENE_FRAMES);
        await this.driver.step(SETTLE_FRAMES);
    }

    public async fireOnce(): Promise<void> {
        this.driver.hold([Key.Space]);
        await this.driver.step();
        this.driver.hold([]);
        await this.driver.step(SHELL_FRAMES);
    }

    public placeAhead(type: ComponentCtor<Component>, isTarget: (entity: Entity) => boolean): void {
        const own = this.driver.ownTank()!, query = new EntityQuery(this.world, [type, LocalPosition]);
        let placed = false;
        query.stream({write: {position: LocalPosition}}, {includeEntity: true}).forEach(({entity, position}) => {
            if (placed || !isTarget(entity)) return;
            placed = true;
            position.x = own.x + TARGET_DISTANCE_UNITS;
            position.y = own.y;
        });
        query.dispose();
    }

    public botShellsInFlight(): number {
        let count = 0;
        const query = new EntityQuery(this.world, [Shell]);
        query.stream({read: {shell: Shell}}).forEach(({shell}) => {
            if (shell.team !== PLAYERS_TEAM) count++;
        });
        query.dispose();
        return count;
    }

    public async stop(): Promise<void> {
        await this.saveData.flush();
        this.world.stop();
    }
}

async function startGame(store: MemorySaveDataStore): Promise<StatsGame> {
    const terminal = new MemoryTerminal(TERMINAL_SIZE), world = new App({platform: projectPlatform()}).createDebugWorld();
    const saveData = await insertSaveData(world, store);
    await startCellsDemo(world, new AnsiCellPresenter(terminal), TANKS_PROJECT);
    const game = new StatsGame(world, new TanksDriver(world, terminal, new TerminalScreen(TERMINAL_SIZE.columns, TERMINAL_SIZE.rows)), saveData);
    await game.driver.step(TITLE_FRAMES);
    return game;
}

function sameStats(a: LifetimeStats, b: LifetimeStats): boolean {
    return JSON.stringify(a) === JSON.stringify(b);
}

async function savedStats(game: StatsGame, store: MemorySaveDataStore): Promise<LifetimeStats | undefined> {
    await game.saveData.flush();
    const text = store.texts.get(STATS_DOCUMENT.key);
    return text === undefined ? undefined : lifetimeStatsOf(JSON.parse(text).data);
}

async function checkPage(): Promise<void> {
    log("--- the STATS page opens from the records with zeros, and goes back to them");
    const game = await startGame(storeWith(TIPS_SEEN)), {driver} = game, labels = driver.config.stats.labels;
    await driver.step(ATTRACT_FRAMES);
    expect(sameStats(game.stats, noLifetimeStats()), "the attract battle counts nothing");
    expect(await game.openStats() && game.sounds.takeHeard() === CONFIRM_SOUND && driver.focusedAction() === TanksMenuAction.CloseStats, "STATS opens with a confirm sound and BACK focused");
    const zeros = [labels.tanksDestroyed, labels.tanksLost, labels.shotsFired, labels.shotsHit, labels.cratesBroken, labels.powerUpsCollected, labels.stagesCleared];
    expect(zeros.every(label => game.shows(label, "0")) && game.shows(labels.accuracy, "--") && game.shows(labels.bestSurvivalWave, "--") && game.shows(labels.timePlayed, "0 min"),
        "it shows zeros, no accuracy without shots and no wave without survival");
    await game.tap(Key.Escape);
    expect(game.sounds.takeHeard() === BACK_SOUND && !game.text().includes(STATS_HEADING) && game.text().includes("R E C O R D S") && driver.focusedAction() === TanksMenuAction.Stats, "Esc goes back to the records with STATS focused");
    await game.tap(Key.Enter);
    await game.tap(Key.Enter);
    expect(!game.text().includes(STATS_HEADING) && driver.focusedAction() === TanksMenuAction.Stats, "BACK does the same");
    driver.connectPad();
    driver.tapPad(GamepadButton.South);
    await driver.step(SETTLE_FRAMES);
    const padOpened = game.text().includes(STATS_HEADING);
    driver.tapPad(GamepadButton.East);
    await driver.step(SETTLE_FRAMES);
    expect(padOpened && !game.text().includes(STATS_HEADING) && game.text().includes("R E C O R D S"), "South opens it and East goes back");
    await game.stop();
}

async function checkCounting(): Promise<void> {
    log("--- a run counts the player's own actions");
    const store = storeWith(TIPS_SEEN), game = await startGame(store), {driver, world} = game, entities = world.entityManager;
    await game.play();
    game.placeAhead(Crate, entity => {
        entities.getComponent<Crate>(entity, Crate)!.hitPoints = ONE_HIT_POINT;
        return true;
    });
    await driver.step();
    await game.fireOnce();
    expect(game.stats.shotsFired === 1 && game.stats.cratesBroken === 1 && game.stats.shotsHit === 0, "a shot at a crate counts a shot and a broken crate, not a hit");
    const own = driver.ownTank()!;
    dropPickup(world, commandBufferOf(world), FIRST_PICKUP_KIND, PICKUP_SERIAL, own.x, own.y);
    await driver.step(SETTLE_FRAMES);
    expect(game.stats.powerUpsCollected === 1, "a power-up counts once");
    const before = {...game.stats};
    game.placeAhead(Tank, entity => {
        const tank = entities.getComponent<Tank>(entity, Tank)!;
        if (tank.playerNumber !== NO_PLAYER) return false;
        tank.protectedUntilTick = UNPROTECTED;
        return true;
    });
    await game.fireOnce();
    expect(game.stats.shotsFired > before.shotsFired && game.stats.shotsHit === before.shotsHit + 1 && game.stats.tanksDestroyed === before.tanksDestroyed + 1, "a shot at a bot counts a hit and a destroyed tank");
    const shots = game.stats.shotsFired;
    const botsFired = await driver.runUntil(() => game.botShellsInFlight() > 0, BOT_FIRE_FRAMES);
    expect(botsFired && game.stats.shotsFired === shots, "the bots' shots do not count");
    const lost = game.stats.tanksLost;
    await driver.runUntil(() => driver.ownTank()?.alive === true, RESPAWN_FRAMES);
    await driver.step(SETTLE_FRAMES);
    driver.destroyOwnTank();
    await driver.step(SETTLE_FRAMES);
    expect(game.stats.tanksLost > lost, "losing the tank counts");
    expect(await savedStats(game, store) === undefined, "nothing is saved while playing");
    await game.tap(Key.Escape);
    const paused = {...game.stats};
    await driver.step(PAUSE_FRAMES);
    expect(paused.playedMs > 0 && sameStats(paused, game.stats), "time does not count while paused");
    await game.tap(Key.Escape);
    driver.setBotKills(0);
    driver.setPlayerKills(driver.config.stages[0].killsToWin);
    await driver.runUntil(() => driver.state.phase === TanksPhase.StageClear, STAGE_CLEAR_FRAMES);
    await driver.step(SETTLE_FRAMES);
    const saved = await savedStats(game, store);
    expect(game.stats.stagesCleared === 1 && saved !== undefined && saved.stagesCleared === 1 && saved.tanksDestroyed === game.stats.tanksDestroyed, "clearing the stage counts and saves the totals");
    await driver.runUntil(() => driver.state.phase === TanksPhase.Playing && driver.ownTank() !== undefined, STAGE_CLEAR_FRAMES);
    await driver.step(SETTLE_FRAMES);
    const destroyed = game.stats.tanksDestroyed;
    driver.setPlayerKills(STAGE_KILLS);
    await driver.step(SETTLE_FRAMES);
    await game.tap(Key.Escape);
    await game.focus(TanksMenuAction.QuitToTitle);
    await game.tap(Key.Enter);
    await driver.runUntil(() => driver.state.phase === TanksPhase.Title && driver.ownTank() === undefined, MAX_SCENE_FRAMES);
    await driver.step(TITLE_FRAMES);
    const quit = await savedStats(game, store);
    expect(quit?.tanksDestroyed === destroyed + STAGE_KILLS && quit.stagesCleared === 1, "quitting to the title saves the unfinished stage");
    await game.stop();
}

async function checkSurvival(): Promise<void> {
    log("--- the best survival wave");
    const store = storeWith(TIPS_SEEN), game = await startGame(store), {driver} = game;
    await game.focus(TanksMenuAction.Mode);
    await game.tap(Key.Right);
    await game.play();
    driver.state.wave = WAVE_FOUR;
    await driver.step(SETTLE_FRAMES);
    driver.state.lives = 0;
    await driver.runUntil(() => driver.state.phase === TanksPhase.GameOver, SETTLE_FRAMES);
    await driver.step(SETTLE_FRAMES);
    const saved = await savedStats(game, store);
    expect(saved?.bestSurvivalWave === WAVE_FOUR + 1 && saved.stagesCleared === 0, "GAME OVER saves the wave reached, and waves are not stages");
    await game.stop();
}

async function checkSavedData(): Promise<void> {
    log("--- saved, reset and damaged stats");
    const store = storeWith(TIPS_SEEN, [STATS_DOCUMENT, SAVED_STATS]), game = await startGame(store), labels = game.driver.config.stats.labels;
    await game.openStats();
    expect(game.shows(labels.tanksDestroyed, "1234") && game.shows(labels.accuracy, "25%") && game.shows(labels.bestSurvivalWave, "12") && game.shows(labels.timePlayed, "2 h 5 min"), "the saved totals show, with accuracy and hours");
    resetTanksProgress(game.world);
    await game.saveData.flush();
    expect(!store.texts.has(STATS_DOCUMENT.key) && sameStats(game.stats, noLifetimeStats()), "a progress reset clears them");
    await game.stop();
    const damaged = await startGame(storeWith(TIPS_SEEN, [STATS_DOCUMENT, {...SAVED_STATS, shotsFired: "many"}]));
    expect(sameStats(damaged.stats, noLifetimeStats()) && warnings.some(text => text.includes(`"${STATS_DOCUMENT.key}"`) && text.includes("unreadable")), "damaged data warns and starts from zero");
    await damaged.stop();
}

async function main(): Promise<void> {
    await checkPage();
    await checkCounting();
    await checkSurvival();
    await checkSavedData();
    expect(errors.length === 0, `no errors logged${errors.length > 0 ? ": " + errors.join(" | ") : ""}`);
    consoleOverride.removeConsoleEventListener(recorder);
    if (failures > 0) {
        console.error(`${failures} tanks lifetime stats integration failures`);
        process.exit(1);
    }
    log("tanks lifetime stats integration test OK");
    process.exit(0);
}

void main();
