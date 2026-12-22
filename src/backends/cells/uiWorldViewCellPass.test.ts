import {describe, expect, test} from "../../engine/testing/harness";
import {MemoryPlatform} from "../../engine/testing/memoryPlatform";
import {createOverlay, createWorldViewScene, RecordingWorldViewSource} from "../../engine/testing/worldViewScene";
import type {ShownSize} from "../../engine/testing/worldViewScene";
import {World} from "../../engine/core/world";
import {Camera} from "../../engine/rendering/camera";
import {TextColor} from "../../engine/rendering/textColor";
import {CellKind, copyCellFrame, NO_COLOR} from "./cellFrame";
import type {CellFrame} from "./cellFrame";
import type {CellPresenter, CellPresenterSize} from "./cellPresenter";
import {installCellsBackend} from "./cellsBackend";
import {CELLS_UI_PASSES} from "./uiCellPassSystem";
import {CELLS_UI_WORLD_VIEW_PASSES} from "./uiWorldViewCellPassSystem";

const COLUMNS = 40;
const ROWS = 12;
const SETTLE_STEPS = 3;
const VIEW_UNITS: ShownSize = {width: 8, height: 4};
const WIDE_PANEL_UNITS: ShownSize = {width: 20, height: 6};
const NARROW_PANEL_UNITS: ShownSize = {width: 5, height: 6};
const OVERLAY_UNITS: ShownSize = {width: 2, height: 1};
const FIRST_LETTER = 0x41;
const SPACE = 0x20;
const DOT = 0x2E;
const TEXT_ROW = 0;
const RGB_ROW = 1;
const SPLIT_ROW = 2;
const BACKGROUND_ROW = 3;
const RGB = 0x336699;
const TOP_RGB = 0x112233;
const WITH_OVERLAY = true;
const WITHOUT_OVERLAY = false;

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

function viewFrame(width: number, height: number): CellFrame {
    const cells = width * height;
    const frame: CellFrame = {
        width, height,
        kind: new Uint8Array(cells), glyph: new Uint32Array(cells), foreground: new Uint32Array(cells), background: new Uint32Array(cells),
        rgb: new Int32Array(cells), rgbTop: new Int32Array(cells),
        backgroundStyle: {glyph: DOT, foreground: TextColor.GREEN, background: TextColor.BLUE},
    };
    for (let x = 0; x < width; x++) {
        frame.kind[TEXT_ROW * width + x] = CellKind.Text;
        frame.glyph[TEXT_ROW * width + x] = FIRST_LETTER + x;
        frame.foreground[TEXT_ROW * width + x] = TextColor.YELLOW;
        frame.background[TEXT_ROW * width + x] = TextColor.RED;
        frame.kind[RGB_ROW * width + x] = CellKind.Rgb;
        frame.rgb[RGB_ROW * width + x] = RGB;
        frame.kind[SPLIT_ROW * width + x] = CellKind.RgbSplit;
        frame.rgbTop[SPLIT_ROW * width + x] = TOP_RGB;
        frame.rgb[SPLIT_ROW * width + x] = NO_COLOR;
        frame.kind[BACKGROUND_ROW * width + x] = CellKind.Background;
    }
    return frame;
}

function render(source: RecordingWorldViewSource, panelUnits: ShownSize, withOverlay: boolean = WITHOUT_OVERLAY): CellFrame {
    const presenter = new FrameKeeper();
    const world = new World({platform: new MemoryPlatform()});
    installCellsBackend(world, presenter, [...CELLS_UI_PASSES, ...CELLS_UI_WORLD_VIEW_PASSES]);
    world.entityManager.createEntity("camera", [new Camera()]);
    createWorldViewScene(world.entityManager, source, VIEW_UNITS, panelUnits);
    if (withOverlay) createOverlay(world.entityManager, OVERLAY_UNITS, TextColor.MAGENTA);
    for (let step = 0; step < SETTLE_STEPS; step++) world.step();
    return presenter.lastFrame!;
}

function indexOf(frame: CellFrame, x: number, y: number): number {
    return y * frame.width + x;
}

describe("UiWorldView on the cells backend", () => {
    test("reports its laid-out size in cells and copies every kind of cell of the newest frame into its rect", () => {
        const source = new RecordingWorldViewSource();
        source.present(viewFrame(VIEW_UNITS.width, VIEW_UNITS.height));
        const frame = render(source, WIDE_PANEL_UNITS);
        expect(source.shown).toEqual(VIEW_UNITS);
        const lastColumn = VIEW_UNITS.width - 1;
        expect(frame.kind[indexOf(frame, lastColumn, TEXT_ROW)]).toBe(CellKind.Text);
        expect(frame.glyph[indexOf(frame, lastColumn, TEXT_ROW)]).toBe(FIRST_LETTER + lastColumn);
        expect(frame.foreground[indexOf(frame, 0, TEXT_ROW)]).toBe(TextColor.YELLOW);
        expect(frame.background[indexOf(frame, 0, TEXT_ROW)]).toBe(TextColor.RED);
        expect(frame.rgb[indexOf(frame, 0, RGB_ROW)]).toBe(RGB);
        expect([frame.kind[indexOf(frame, 0, SPLIT_ROW)], frame.rgbTop[indexOf(frame, 0, SPLIT_ROW)], frame.rgb[indexOf(frame, 0, SPLIT_ROW)]]).toEqual([CellKind.RgbSplit, TOP_RGB, NO_COLOR]);
        expect([frame.glyph[indexOf(frame, 0, BACKGROUND_ROW)], frame.foreground[indexOf(frame, 0, BACKGROUND_ROW)], frame.background[indexOf(frame, 0, BACKGROUND_ROW)]])
            .toEqual([DOT, TextColor.GREEN, TextColor.BLUE]);
        expect(frame.kind[indexOf(frame, VIEW_UNITS.width, TEXT_ROW)]).toBe(CellKind.Background);
        expect(source.framesShown).toBeGreaterThan(0);
    });

    test("is clipped like other UI content and copies only what a smaller frame covers", () => {
        const clipped = new RecordingWorldViewSource();
        clipped.present(viewFrame(VIEW_UNITS.width, VIEW_UNITS.height));
        const narrow = render(clipped, NARROW_PANEL_UNITS);
        expect(clipped.shown).toEqual(VIEW_UNITS);
        expect(narrow.glyph[indexOf(narrow, NARROW_PANEL_UNITS.width - 1, TEXT_ROW)]).toBe(FIRST_LETTER + NARROW_PANEL_UNITS.width - 1);
        expect(narrow.kind[indexOf(narrow, NARROW_PANEL_UNITS.width, TEXT_ROW)]).toBe(CellKind.Background);
        const small = new RecordingWorldViewSource();
        small.present(viewFrame(OVERLAY_UNITS.width, VIEW_UNITS.height));
        const partial = render(small, WIDE_PANEL_UNITS);
        expect(partial.kind[indexOf(partial, OVERLAY_UNITS.width, TEXT_ROW)]).toBe(CellKind.Background);
        expect(partial.glyph[indexOf(partial, OVERLAY_UNITS.width - 1, TEXT_ROW)]).toBe(FIRST_LETTER + OVERLAY_UNITS.width - 1);
    });

    test("UI drawn after the view draws over it", () => {
        const source = new RecordingWorldViewSource();
        source.present(viewFrame(VIEW_UNITS.width, VIEW_UNITS.height));
        const frame = render(source, WIDE_PANEL_UNITS, WITH_OVERLAY);
        expect([frame.glyph[indexOf(frame, 0, TEXT_ROW)], frame.background[indexOf(frame, 0, TEXT_ROW)]]).toEqual([SPACE, TextColor.MAGENTA]);
        expect(frame.glyph[indexOf(frame, OVERLAY_UNITS.width, TEXT_ROW)]).toBe(FIRST_LETTER + OVERLAY_UNITS.width);
    });
});
