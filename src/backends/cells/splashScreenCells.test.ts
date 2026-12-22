import {describe, expect, test} from "../../engine/testing/harness";
import {MemoryPlatform} from "../../engine/testing/memoryPlatform";
import {World} from "../../engine/core/world";
import {ENGINE_MARK_COLORS} from "../../engine/project/engineMark";
import {DEFAULT_SPLASH_DURATION_MS} from "../../engine/project/projectSplash";
import {showProjectSplash} from "../../engine/project/splashScreen";
import {ENGINE_CREDIT_TEXT} from "../../engine/project/splashScreenContent";
import {startGame} from "../../engine/project/startGame";
import {GREEN_SHIFT, RED_SHIFT, SIX_BITS_PER_CHANNEL_MASK} from "../../engine/rendering/packedRgb";
import {copyCellFrame} from "./cellFrame";
import type {CellFrame} from "./cellFrame";
import type {CellPresenter, CellPresenterSize} from "./cellPresenter";
import {installCellsBackend} from "./cellsBackend";
import {CELLS_UI_PASSES} from "./uiCellPassSystem";

const COLUMNS = 80;
const ROWS = 24;
const SETTLE_STEPS = 3;
const MARK_CYAN = "c";

class FrameKeeper implements CellPresenter {
    public lastFrame: CellFrame | undefined;

    public size(): CellPresenterSize {
        return {columns: COLUMNS, rows: ROWS};
    }

    public onResize(): () => void {
        return () => undefined;
    }

    public start(): void {
    }

    public stop(): void {
    }

    public present(frame: CellFrame): void {
        this.lastFrame = copyCellFrame(frame);
    }
}

function rowTexts(frame: CellFrame): string[] {
    return Array.from({length: frame.height}, (_, y) => Array.from({length: frame.width}, (_, x) => String.fromCodePoint(frame.glyph[y * frame.width + x])).join(""));
}

function packedMarkColor(symbol: string): number {
    const [red, green, blue] = ENGINE_MARK_COLORS[symbol];
    return ((red << RED_SHIFT) | (green << GREEN_SHIFT) | blue) & SIX_BITS_PER_CHANNEL_MASK;
}

describe("the splash screen on the cells backend", () => {
    test("draws the engine mark as half blocks with the credit centred below it", async () => {
        const presenter = new FrameKeeper();
        const world = new World({platform: new MemoryPlatform()});
        installCellsBackend(world, presenter, CELLS_UI_PASSES);
        await startGame(world, {splash: {settings: {durationMs: DEFAULT_SPLASH_DURATION_MS, skippable: true}, show: showProjectSplash}});
        for (let step = 0; step < SETTLE_STEPS; step++) world.step();
        const frame = presenter.lastFrame!;
        const creditRow = rowTexts(frame).findIndex(row => row.includes(ENGINE_CREDIT_TEXT));
        const creditColumn = rowTexts(frame)[creditRow].indexOf(ENGINE_CREDIT_TEXT);
        expect(Math.abs(creditColumn * 2 + ENGINE_CREDIT_TEXT.length - COLUMNS) <= 1).toBe(true);
        const cyan = packedMarkColor(MARK_CYAN);
        const showsCyan = (index: number) => (frame.rgb[index] & SIX_BITS_PER_CHANNEL_MASK) === cyan || (frame.rgbTop[index] & SIX_BITS_PER_CHANNEL_MASK) === cyan;
        const markRows = new Set(Array.from(frame.rgb.keys()).filter(showsCyan).map(index => Math.floor(index / COLUMNS)));
        expect(markRows.size > 0 && [...markRows].every(row => row < creditRow)).toBe(true);
    });
});
