import {describe, expect, test} from "../../engine/testing/harness";
import {MemoryPlatform} from "../../engine/testing/memoryPlatform";
import {createLinesScene} from "../../engine/testing/uiLinesScene";
import type {ShownSize} from "../../engine/testing/worldViewScene";
import {World} from "../../engine/core/world";
import {Camera} from "../../engine/rendering/camera";
import {TextColor} from "../../engine/rendering/textColor";
import type {UiLines} from "../../engine/ui/lines/uiLines";
import {copyCellFrame} from "./cellFrame";
import type {CellFrame} from "./cellFrame";
import type {CellPresenter, CellPresenterSize} from "./cellPresenter";
import {installCellsBackend} from "./cellsBackend";
import {CELLS_UI_LINES_PASSES} from "./uiLinesCellPassSystem";
import {CELLS_UI_PASSES} from "./uiCellPassSystem";
import {cellLineGlyph} from "./uiLinesCellPainter";

const COLUMNS = 30;
const ROWS = 12;
const SETTLE_STEPS = 3;
const LINES_UNITS: ShownSize = {width: 20, height: 10};
const NARROW_PANEL_UNITS: ShownSize = {width: 6, height: 10};
const UNDRAWN = 0;
const HORIZONTAL = 0x2500;
const VERTICAL = 0x2502;
const FALLING = 0x2572;
const RISING = 0x2571;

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

function render(draw: (lines: UiLines) => void, panelUnits: ShownSize = LINES_UNITS): CellFrame {
    const presenter = new FrameKeeper();
    const world = new World({platform: new MemoryPlatform()});
    installCellsBackend(world, presenter, [...CELLS_UI_PASSES, ...CELLS_UI_LINES_PASSES]);
    world.entityManager.createEntity("camera", [new Camera()]);
    draw(createLinesScene(world.entityManager, LINES_UNITS, panelUnits));
    for (let step = 0; step < SETTLE_STEPS; step++) world.step();
    return presenter.lastFrame!;
}

function glyphAt(frame: CellFrame, x: number, y: number): number {
    return frame.glyph[y * frame.width + x];
}

function row(frame: CellFrame, y: number, from: number, to: number): number[] {
    return Array.from({length: to - from}, (_, index) => glyphAt(frame, from + index, y));
}

describe("UiLines on the cells backend", () => {
    test("steps through the cells a line crosses with a box glyph for its slope, in its colour", () => {
        const frame = render(lines => {
            lines.line(1, 1, 8, 1, TextColor.RED);
            lines.line(12, 2, 12, 6, TextColor.GREEN);
            lines.line(14, 2, 18, 4, TextColor.YELLOW);
        });
        expect(row(frame, 1, 0, 10)).toEqual([UNDRAWN, ...Array(8).fill(HORIZONTAL), UNDRAWN]);
        expect(frame.foreground[1 * frame.width + 4]).toBe(TextColor.RED);
        expect([2, 3, 4, 5, 6].map(y => glyphAt(frame, 12, y))).toEqual(Array(5).fill(VERTICAL));
        expect([glyphAt(frame, 14, 2), glyphAt(frame, 18, 4)]).toEqual([FALLING, FALLING]);
        expect(frame.foreground[4 * frame.width + 18]).toBe(TextColor.YELLOW);
    });

    test("picks the glyph from the slope as it looks on screen, where a cell is twice as tall as wide", () => {
        expect(cellLineGlyph({x: 6, y: 1})).toBe(HORIZONTAL);
        expect(cellLineGlyph({x: 2, y: 1})).toBe(FALLING);
        expect(cellLineGlyph({x: 2, y: -1})).toBe(RISING);
        expect(cellLineGlyph({x: 1, y: 4})).toBe(VERTICAL);
    });

    test("is clipped by its node's clip rect", () => {
        const frame = render(lines => lines.line(0, 3, 19, 3, TextColor.WHITE), NARROW_PANEL_UNITS);
        expect(row(frame, 3, 0, NARROW_PANEL_UNITS.width)).toEqual(Array(NARROW_PANEL_UNITS.width).fill(HORIZONTAL));
        expect(glyphAt(frame, NARROW_PANEL_UNITS.width, 3)).toBe(UNDRAWN);
    });
});
