import {App} from "../../../src/engine/core";
import type {DebugWorld} from "../../../src/engine/core";
import type {CoveredScreenEdges} from "../../../src/engine/rendering";
import {inflate} from "../../../src/engine/rendering/3d";
import type {PlatformSite} from "../../../src/engine/platform";
import {MemorySaveDataStore, SaveData, saveDocumentText} from "../../../src/engine/saveData";
import type {SaveDataStore} from "../../../src/engine/saveData";
import {MemoryPlatform, MemoryTerminal} from "../../../src/engine/testing/memoryPlatform";
import {AnsiCellPresenter, nodePlatform} from "../../../src/hosts/terminal";
import {copyPixelFrame} from "../../../src/backends/pixels/pixelFrame";
import type {PixelFrame} from "../../../src/backends/pixels/pixelFrame";
import type {PixelPresenter} from "../../../src/backends/pixels/pixelPresenter";
import {MarbleMedal} from "../../../demo/marble/generated/resources";
import {UNKNOWN_RUN} from "../../../demo/marble/scripts/rankedRuns";
import {noProgress, PROGRESS_DOCUMENT} from "../../../demo/marble/scripts/saveDocument";
import type {LevelRecord} from "../../../demo/marble/scripts/saveDocument";
import {MARBLE_PROJECT, startCellsDemo, startPixelsDemo} from "../demoProjects";
import {DESKTOP_WINDOW, reportHostWindow} from "../hostWindow";
import {MarbleHostCommandLog} from "./hostCommandLog";
import {MarbleDriver} from "./driver";
import {MarbleScreen} from "./screen";
import type {TerminalSize} from "./screen";

export const CELLS_SIZE: TerminalSize = {columns: 80, rows: 24};
export const PIXEL_SCREEN = {columns: 100, rows: 40, cellWidthPx: 8, cellHeightPx: 16};

export interface MarbleSession {
    readonly world: DebugWorld;
    readonly platform: MemoryPlatform;
    readonly driver: MarbleDriver;
    readonly hostCommands: MarbleHostCommandLog;
    readonly saveData: SaveData;
    screen(): string;
}

export interface PixelSession extends MarbleSession {
    lastFrame(): PixelFrame | undefined;
}

export interface SavedLevel extends LevelRecord {
    readonly id: string;
}

const NO_FRAME: PixelFrame | undefined = undefined;
const NO_SCREEN_TEXT = "";
const NO_GEMS = 0;

export function progressStore(levels: readonly SavedLevel[], unlocked: readonly string[]): MemorySaveDataStore {
    const records = new Map(levels.map(level => [level.id, {bestTimeMs: level.bestTimeMs, fewestFalls: level.fewestFalls, bestMedal: level.bestMedal, mostGems: level.mostGems, topRuns: level.topRuns}]));
    const data = {...noProgress(), records, unlocked: new Set(unlocked)};
    return new MemorySaveDataStore([[PROGRESS_DOCUMENT.key, saveDocumentText(PROGRESS_DOCUMENT.version, PROGRESS_DOCUMENT.write!(data))]]);
}

export function record(id: string, bestTimeMs: number, fewestFalls: number, bestMedal: MarbleMedal = MarbleMedal.None, mostGems: number = NO_GEMS): SavedLevel {
    return {id, bestTimeMs, fewestFalls, bestMedal, mostGems, topRuns: [{timeMs: bestTimeMs, falls: fewestFalls, gems: mostGems, run: UNKNOWN_RUN}]};
}

function newWorld(site: PlatformSite | undefined): {world: DebugWorld; platform: MemoryPlatform} {
    const platform = new MemoryPlatform({fileSource: nodePlatform().files, inflate, site});
    return {world: new App({platform}).createDebugWorld(), platform};
}

export async function startCellsMarble(store: SaveDataStore, size: TerminalSize = CELLS_SIZE, site?: PlatformSite): Promise<MarbleSession> {
    const {world, platform} = newWorld(site);
    const saveData = world.resources.insert(await SaveData.open(store));
    const terminal = new MemoryTerminal(size);
    await startCellsDemo(world, new AnsiCellPresenter(terminal), MARBLE_PROJECT);
    const hostCommands = new MarbleHostCommandLog();
    hostCommands.install(world);
    reportHostWindow(world, DESKTOP_WINDOW);
    const screen = new MarbleScreen(terminal, size);
    return {world, platform, driver: new MarbleDriver(world, hostCommands), hostCommands, saveData, screen: () => screen.text()};
}

export async function startPixelsMarble(store: SaveDataStore, size: TerminalSize = PIXEL_SCREEN, site?: PlatformSite, covered?: CoveredScreenEdges): Promise<PixelSession> {
    const {world, platform} = newWorld(site);
    const saveData = world.resources.insert(await SaveData.open(store));
    let frame = NO_FRAME;
    const presenter: PixelPresenter = {
        size: () => ({widthPx: size.columns * PIXEL_SCREEN.cellWidthPx, heightPx: size.rows * PIXEL_SCREEN.cellHeightPx}),
        safeArea: () => covered,
        onResize: () => () => undefined,
        start: () => undefined,
        stop: () => undefined,
        present: presented => {
            frame = copyPixelFrame(presented);
        },
    };
    await startPixelsDemo(world, presenter, MARBLE_PROJECT);
    const hostCommands = new MarbleHostCommandLog();
    hostCommands.install(world);
    return {world, platform, driver: new MarbleDriver(world, hostCommands), hostCommands, saveData, screen: () => NO_SCREEN_TEXT, lastFrame: () => frame};
}
