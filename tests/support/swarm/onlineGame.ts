import type {PixelPresenterSize} from "../../../src/backends/pixels";
import {App, EntityQuery} from "../../../src/engine/core";
import type {DebugWorld} from "../../../src/engine/core";
import {GamepadButton, Key, PointerKind} from "../../../src/engine/input";
import {leaderboardsOf} from "../../../src/engine/leaderboards";
import {json, pageOf, row, ScriptedSite} from "../../../src/engine/leaderboards/leaderboardTestRig";
import {NameMenuField} from "../../../src/engine/leaderboards/menu";
import {HALF} from "../../../src/engine/math/units";
import {NetworkClient} from "../../../src/engine/network";
import type {NetworkClientTransport} from "../../../src/engine/network";
import type {PlatformSite} from "../../../src/engine/platform/platform";
import {Camera, ScreenSize} from "../../../src/engine/rendering";
import type {CoveredScreenEdges} from "../../../src/engine/rendering";
import {MemorySaveDataStore, SaveData} from "../../../src/engine/saveData";
import type {MemoryNetwork} from "../../../src/engine/testing/memoryNetwork";
import {MemoryPlatform, MemoryTerminal} from "../../../src/engine/testing/memoryPlatform";
import {UiFocus, UiTextField} from "../../../src/engine/ui";
import {AnsiCellPresenter, nodePlatform} from "../../../src/hosts/terminal";
import type {TerminalSize} from "../../../src/hosts/terminal";
import {SwarmConfig, SwarmPhase} from "../../../demo/swarm/generated/config";
import {SwarmRunRequests} from "../../../demo/swarm/scripts/flow/runTransitions";
import {seededSwarmFiles} from "../demoFrameHashLaunch";
import {pendingWorkSettled} from "../demoFrameHashScripts";
import {startCellsDemo, startPixelsDemo, SWARM_PROJECT} from "../demoProjects";
import {isInUiTree, shownEntities, shownTexts} from "../onlineScores";
import {PhonePixelPresenter} from "../phoneScreens";
import {TerminalScreen} from "../terminalScreen";
import {panelArea} from "../uiPanels";
import type {ScreenUnits} from "../uiPanels";
import {SwarmDriver} from "./driver";
import {FRAME_MS, KEEP_LAST_FRAME, SETTLE_FRAMES} from "./testConstants";
import {pressPointerAt} from "./titleChecks";

const SEED = 20261113;
const MAX_WAIT_FRAMES = 600;
const DELAY_MARGIN_FRAMES = 4;
const NO_SCREEN_TEXT = "";
const NOTHING_FOCUSED = "nothing";
const LISTED_ROWS = 10;
const LAST_PLACE = 1000;

export const LARGEST_SCORE = 75_000_000;
export const HIGHEST_WAVE = 1000;
export const WIDEST_NAME = "WWWWWWWWWWWW";
export const HIGH_SCORES_PANEL = "highScoresPanel";
export const GAME_OVER_PANEL = "gameOverPanel";
export const NAME_PANEL = "nameMenuPanel";

export interface SwarmConnection {
    readonly network: Pick<MemoryNetwork, "clientTransport" | "now">;
    readonly clientTransport?: NetworkClientTransport;
    readonly afterStep: () => void;
}

interface OnlineWorld {
    readonly world: DebugWorld;
    readonly platform: MemoryPlatform;
}

export class OnlineSwarm {
    public constructor(
        public readonly world: DebugWorld, public readonly driver: SwarmDriver, public readonly platform: MemoryPlatform, private readonly screenTextOf: () => string,
    ) {
    }

    public get screenText(): string {
        return this.screenTextOf();
    }

    public get size(): ScreenUnits {
        const query = new EntityQuery(this.world, [Camera, ScreenSize]), {x, y} = query.getSingleton({screen: ScreenSize}).screen;
        query.dispose();
        return {columns: x, rows: y};
    }

    public get focusedName(): string {
        const {focused} = this.world.resources.getOrCreate(UiFocus);
        return isInUiTree(this.world, focused) ? this.world.entityManager.nameOf(focused) ?? NOTHING_FOCUSED : NOTHING_FOCUSED;
    }

    public async step(frames: number = SETTLE_FRAMES): Promise<void> {
        for (let frame = 0; frame < frames; frame++) {
            this.driver.step();
            await pendingWorkSettled();
        }
    }

    public async press(...keys: readonly Key[]): Promise<void> {
        for (const key of keys) {
            this.driver.tap(key);
            await this.step();
        }
    }

    public async pressPad(...buttons: readonly GamepadButton[]): Promise<void> {
        for (const button of buttons) {
            this.driver.tapPad(button);
            await this.step();
        }
    }

    public async type(text: string): Promise<void> {
        this.driver.input.enqueue({type: "text", text});
        await this.step();
    }

    public async tapOn(name: string, pointerKind: PointerKind = PointerKind.Mouse, alongWidth: number = HALF): Promise<void> {
        const {x, y, width, height} = panelArea(this.world, name);
        await this.tapAt(x + width * alongWidth, y + height * HALF, pointerKind);
    }

    public async tapAt(x: number, y: number, pointerKind: PointerKind): Promise<void> {
        pressPointerAt(this.world, this.driver, x, y, pointerKind);
        await this.step();
    }

    public shows(name: string): boolean {
        return shownEntities(this.world, name).length > 0;
    }

    public textOf(name: string): string {
        return shownTexts(this.world, name).map(text => text.trim()).join("|");
    }

    public typedName(): string | undefined {
        const query = new EntityQuery(this.world, [NameMenuField, UiTextField]), name = query.tryGetSingleton({field: UiTextField})?.field.text;
        query.dispose();
        return name;
    }

    public async play(): Promise<boolean> {
        await this.press(Key.Enter);
        return this.waitFor(SwarmPhase.Playing);
    }

    public async waitFor(phase: SwarmPhase): Promise<boolean> {
        for (let frame = 0; frame < MAX_WAIT_FRAMES && this.driver.state.phase !== phase; frame++) await this.step(1);
        return this.driver.state.phase === phase;
    }

    public async loseWith(score: number, wave: number): Promise<void> {
        Object.assign(this.driver.state, {score, wave, phase: SwarmPhase.GameOver});
        await this.step();
        await leaderboardsOf(this.world).settled();
        await this.step(Math.ceil(this.world.resources.get(SwarmConfig).hud.gameOver.confirmDelayMs / FRAME_MS) + DELAY_MARGIN_FRAMES);
    }

    public async returnToTitle(): Promise<boolean> {
        this.world.resources.getOrCreate(SwarmRunRequests).returnToTitle = true;
        const back = await this.waitFor(SwarmPhase.Title);
        await this.step();
        return back;
    }
}

export function siteWithWidestList(): ScriptedSite {
    const site = new ScriptedSite(), details = {wave: HIGHEST_WAVE}, own = row(LAST_PLACE, WIDEST_NAME, LARGEST_SCORE, details);
    const others = Array.from({length: LISTED_ROWS}, (_, index) => row(index + 1, `${WIDEST_NAME.slice(1)}${index}`, LARGEST_SCORE, details));
    site.list = json(pageOf(LAST_PLACE, others, own));
    site.post = json(pageOf(LAST_PLACE, others, own));
    return site;
}

async function newOnlineWorld(site: PlatformSite | undefined, connection: SwarmConnection | undefined): Promise<OnlineWorld> {
    const host = nodePlatform(), platform = new MemoryPlatform({fileSource: seededSwarmFiles(host.files, SEED), inflate: host.inflate, site});
    const world = new App({platform}).createDebugWorld();
    world.resources.insert(await SaveData.open(new MemorySaveDataStore()));
    if (connection !== undefined) world.resources.insert(new NetworkClient(connection.clientTransport ?? connection.network.clientTransport, connection.network.now));
    return {world, platform};
}

export async function startOnlineTerminal(site: PlatformSite | undefined, size: TerminalSize, connection?: SwarmConnection): Promise<OnlineSwarm> {
    const {world, platform} = await newOnlineWorld(site, connection), terminal = new MemoryTerminal(size), screen = new TerminalScreen(size.columns, size.rows);
    await startCellsDemo(world, new AnsiCellPresenter(terminal), SWARM_PROJECT);
    const driver = new SwarmDriver(world, () => {
        screen.write(terminal.text());
        terminal.clear();
        connection?.afterStep();
    });
    const game = new OnlineSwarm(world, driver, platform, () => screen.text());
    await game.step();
    return game;
}

export interface SwarmWindow extends PixelPresenterSize {
    readonly covered?: CoveredScreenEdges;
}

export async function startOnlineWindow(site: PlatformSite | undefined, window: SwarmWindow, connection?: SwarmConnection): Promise<OnlineSwarm> {
    const {world, platform} = await newOnlineWorld(site, connection), presenter = new PhonePixelPresenter(window, window.covered);
    await startPixelsDemo(world, presenter, SWARM_PROJECT);
    const driver = new SwarmDriver(world, () => {
        presenter.frames.splice(0, presenter.frames.length - KEEP_LAST_FRAME);
        connection?.afterStep();
    });
    const game = new OnlineSwarm(world, driver, platform, () => NO_SCREEN_TEXT);
    await game.step();
    return game;
}
