import {App} from "../../../src/engine/core";
import type {DebugWorld} from "../../../src/engine/core";
import {PixelRenderSettings} from "../../../src/backends/pixels";
import type {PixelPresenterSize} from "../../../src/backends/pixels";
import {Key} from "../../../src/engine/input";
import {leaderboardsOf} from "../../../src/engine/leaderboards";
import {ScriptedSite} from "../../../src/engine/leaderboards/leaderboardTestRig";
import {NetworkClient} from "../../../src/engine/network";
import type {NetworkClientTransport} from "../../../src/engine/network";
import type {PlatformSite} from "../../../src/engine/platform/platform";
import type {MemorySaveDataStore} from "../../../src/engine/saveData";
import type {MemoryNetwork} from "../../../src/engine/testing/memoryNetwork";
import {MemoryPlatform, MemoryTerminal} from "../../../src/engine/testing/memoryPlatform";
import {AnsiCellPresenter, nodePlatform} from "../../../src/hosts/terminal";
import {TanksPhase, TanksRunOptions} from "../../../demo/tanks/generated/resources";
import type {TanksRun, TanksState} from "../../../demo/tanks/generated/resources";
import {NO_PLAYER} from "../../../demo/tanks/scripts/components";
import {TITLE_SCENE_FILE} from "../../../demo/tanks/scripts/flow/runPhases";
import {FIRST_STAGE, runRequestsOf} from "../../../demo/tanks/scripts/flow/runTransitions";
import {highScoreTableOf} from "../../../demo/tanks/scripts/progress/highScores";
import {highScoresOf, TanksProgress} from "../../../demo/tanks/scripts/progress/progress";
import type {RecordTable} from "../../../demo/tanks/scripts/progress/progress";
import {TanksMenuAction} from "../../../demo/tanks/scripts/ui/menu/menuComponents";
import {startCellsDemo, startPixelsDemo, TANKS_PROJECT} from "../demoProjects";
import {PhonePixelPresenter} from "../phoneScreens";
import type {ScreenWindow} from "../phoneScreens";
import {TerminalScreen} from "../terminalScreen";
import type {ScreenUnits} from "../uiPanels";
import {TanksDriver} from "./tanksDriver";
import {insertSaveData, tipsSeenStore} from "./tanksSaves";

export const SITE_FOLDER = "https://games.example/play/tanks/";
export const PLAYER = "ADA";
export const NORMAL = "NORMAL";
export const KILLS = 12;
export const TERMINAL_SIZE: ScreenUnits = {columns: 80, rows: 24};
export const TERMINAL_LAYOUT: ScreenUnits = {columns: 80, rows: 23};
export const MAX_WAIT_FRAMES = 600;

const KEEP_LAST_FRAME = 1;
const BOT_KILLS_TO_END = 99;
const NO_LIVES = 0;
const SETTLE_FRAMES = 5;
const ROW_UNITS = 2;
const NO_NAME = "";

export interface SentPost {
    readonly url: string;
    readonly body: unknown;
}

export interface TanksStart {
    readonly site?: PlatformSite;
    readonly network?: MemoryNetwork;
    readonly clientTransport?: NetworkClientTransport;
    readonly afterStep?: () => void;
    readonly window?: ScreenWindow;
    readonly playerName?: string;
}

export class TanksGame {
    public constructor(public readonly world: DebugWorld, public readonly driver: TanksDriver, public readonly site: ScriptedSite, public readonly store: MemorySaveDataStore) {
    }

    public get state(): TanksState {
        return this.driver.state;
    }

    public get posts(): SentPost[] {
        return this.site.requests.filter(({method}) => method === "POST").map(({url, body}) => ({url, body}));
    }

    public localScores(table: RecordTable): number[] {
        return highScoreTableOf(highScoresOf(this.world.resources.get(TanksProgress), table), NORMAL).map(({score}) => score);
    }

    public async settle(): Promise<void> {
        await this.driver.step(SETTLE_FRAMES);
        await leaderboardsOf(this.world).settled();
        await this.driver.step(SETTLE_FRAMES);
    }

    public async press(...keys: readonly Key[]): Promise<void> {
        for (const key of keys) {
            this.driver.tap(key);
            await this.settle();
        }
    }

    public async focus(action: TanksMenuAction): Promise<boolean> {
        for (let step = 0; step < Object.keys(TanksMenuAction).length && this.driver.focusedAction() !== action; step++) await this.press(Key.Down);
        return this.driver.focusedAction() === action;
    }

    public async choose(action: TanksMenuAction): Promise<boolean> {
        const focused = await this.focus(action);
        await this.press(Key.Enter);
        return focused;
    }

    public playing(): Promise<boolean> {
        return this.driver.runUntil(() => this.state.phase === TanksPhase.Playing && this.driver.tanks().some(({player}) => player !== NO_PLAYER), MAX_WAIT_FRAMES);
    }

    public async play(run: TanksRun, stage: number = FIRST_STAGE): Promise<boolean> {
        const requests = runRequestsOf(this.world);
        this.world.resources.get(TanksRunOptions).run = run;
        requests.start = true;
        requests.startStage = stage;
        const started = await this.playing();
        await this.settle();
        return started;
    }

    public async retry(): Promise<boolean> {
        runRequestsOf(this.world).retry = true;
        await this.driver.step();
        const started = await this.playing();
        await this.settle();
        return started;
    }

    public async lose(score: number): Promise<boolean> {
        this.state.score = score;
        this.state.kills = KILLS;
        if (this.state.survival) this.state.lives = NO_LIVES;
        else this.driver.setBotKills(BOT_KILLS_TO_END);
        const over = await this.driver.runUntil(() => this.state.phase === TanksPhase.GameOver, MAX_WAIT_FRAMES);
        await this.settle();
        return over;
    }

    public async winLastStage(): Promise<boolean> {
        this.driver.setPlayerKills(this.driver.config.stages[this.state.stage].killsToWin);
        const won = await this.driver.runUntil(() => this.state.phase === TanksPhase.Victory, MAX_WAIT_FRAMES);
        await this.settle();
        return won;
    }

    public async onTitle(): Promise<boolean> {
        const back = await this.driver.runUntil(() => this.state.phase === TanksPhase.Title && this.driver.activeScene() === TITLE_SCENE_FILE, MAX_WAIT_FRAMES);
        await this.settle();
        return back;
    }

    public quitToTitle(): Promise<boolean> {
        runRequestsOf(this.world).returnToTitle = true;
        return this.onTitle();
    }

    public screenUnits(window: PixelPresenterSize): ScreenUnits {
        const pixelsPerUnit = this.world.resources.get(PixelRenderSettings).pixelsPerScreenUnitX;
        return {columns: window.widthPx / pixelsPerUnit, rows: window.heightPx / pixelsPerUnit / ROW_UNITS};
    }
}

export async function startTanks({site, network, clientTransport = network?.clientTransport, afterStep, window, playerName = PLAYER}: TanksStart): Promise<TanksGame> {
    const terminal = new MemoryTerminal(TERMINAL_SIZE), store = tipsSeenStore(), presenter = window === undefined ? undefined : new PhonePixelPresenter(window, window.covered);
    const world = new App({platform: new MemoryPlatform({fileSource: nodePlatform().files, site})}).createDebugWorld();
    await insertSaveData(world, store);
    if (network !== undefined && clientTransport !== undefined) world.resources.insert(new NetworkClient(clientTransport, network.now));
    if (presenter === undefined) await startCellsDemo(world, new AnsiCellPresenter(terminal), TANKS_PROJECT);
    else await startPixelsDemo(world, presenter, TANKS_PROJECT);
    const driver = new TanksDriver(world, terminal, new TerminalScreen(TERMINAL_SIZE.columns, TERMINAL_SIZE.rows), () => {
        presenter?.frames.splice(0, presenter.frames.length - KEEP_LAST_FRAME);
        afterStep?.();
    });
    const game = new TanksGame(world, driver, site instanceof ScriptedSite ? site : new ScriptedSite(SITE_FOLDER), store);
    await game.settle();
    if (site !== undefined && playerName !== NO_NAME) leaderboardsOf(world).rename(playerName);
    await game.settle();
    return game;
}
