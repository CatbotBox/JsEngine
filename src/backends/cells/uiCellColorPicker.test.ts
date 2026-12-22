import {describe, expect, test} from "../../engine/testing/harness";
import {MemoryPlatform} from "../../engine/testing/memoryPlatform";
import {createSystems, World} from "../../engine/core";
import type {Entity} from "../../engine/core";
import {Camera} from "../../engine/rendering/camera";
import {SIX_BITS_PER_CHANNEL_MASK} from "../../engine/rendering/packedRgb";
import {TextColor} from "../../engine/rendering/textColor";
import {UiButton} from "../../engine/ui/controls/uiButton";
import {UI_BUTTON_SYSTEMS} from "../../engine/ui/controls/uiButtonSystem";
import {UiColorField} from "../../engine/ui/fields/uiColorField";
import {HEX_COLOR_COLUMNS} from "../../engine/ui/fields/uiColorFieldColumns";
import {UI_COLOR_FIELD_SYSTEMS} from "../../engine/ui/fields/uiColorFieldSystem";
import {DEFAULT_COLOR_MARKER_LIGHT, DEFAULT_COLOR_SWATCH_COLUMNS, DEFAULT_COLOR_SWATCH_GAP_COLUMNS} from "../../engine/ui/fields/uiColorFieldTheme";
import type {UiColorPicker} from "../../engine/ui/fields/uiColorPicker";
import {sampleFraction} from "../../engine/ui/fields/uiColorPickerAxis";
import {colorPickerOf, openColorPicker} from "../../engine/ui/fields/uiColorPickerPopup";
import {rgbOfHsv} from "../../engine/ui/fields/uiColorValue";
import {UiContentBox} from "../../engine/ui/node/uiContentBox";
import {measuredContentOf} from "../../engine/ui/node/uiEntityContent";
import {UI_INPUT_SYSTEMS} from "../../engine/ui/input/uiInputSystems";
import {UiOffset} from "../../engine/ui/node/uiOffset";
import {UI_POPUP_SYSTEMS} from "../../engine/ui/popup/uiPopupDismissSystem";
import {CellKind, copyCellFrame, NO_COLOR} from "./cellFrame";
import type {CellFrame} from "./cellFrame";
import type {CellPresenter, CellPresenterSize} from "./cellPresenter";
import {installCellsBackend} from "./cellsBackend";
import {CELLS_UI_PASSES} from "./uiCellPassSystem";

const COLUMNS = 48;
const ROWS = 24;
const SETTLE_STEPS = 3;
const FIELD_X = 1;
const FIELD_Y = 1;
const RED = 0xFF0000;
const BLACK = 0x000000;
const RED_HUE = 0;
const HALF_ROWS_PER_CELL = 2;
const SAMPLES_ACROSS_A_CELL = 1;
const SAMPLED_COLUMN = 1;
const SAMPLED_ROW = 2;
const HEX_LEFT = FIELD_X + DEFAULT_COLOR_SWATCH_COLUMNS + DEFAULT_COLOR_SWATCH_GAP_COLUMNS;

type Halves = readonly [top: number, bottom: number];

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

interface Rendered {
    readonly frame: CellFrame;
    readonly picker: UiColorPicker;
    readonly world: World;
}

function halvesAt(frame: CellFrame, x: number, y: number): Halves {
    const index = y * frame.width + x;
    if (frame.kind[index] === CellKind.Rgb) return [frame.rgb[index], frame.rgb[index]];
    if (frame.kind[index] === CellKind.RgbSplit) return [frame.rgbTop[index], frame.rgb[index]];
    return [NO_COLOR, NO_COLOR];
}

function quantised(rgb: number): number {
    return rgb & SIX_BITS_PER_CHANNEL_MASK;
}

function renderOpenPicker(): Rendered {
    const presenter = new FrameKeeper();
    const world = new World({platform: new MemoryPlatform()});
    installCellsBackend(world, presenter, CELLS_UI_PASSES);
    createSystems(world, [...UI_INPUT_SYSTEMS, ...UI_BUTTON_SYSTEMS, ...UI_POPUP_SYSTEMS, ...UI_COLOR_FIELD_SYSTEMS]);
    world.entityManager.createEntity("camera", [new Camera()]);
    const button = Object.assign(new UiButton(), {border: "none", paddingX: 0, foreground: TextColor.WHITE});
    const field = world.entityManager.createEntity("tint", [Object.assign(new UiColorField(), {value: RED}), button, Object.assign(new UiOffset(), {x: FIELD_X, y: FIELD_Y})]);
    world.step();
    openColorPicker(world, field);
    for (let step = 0; step < SETTLE_STEPS; step++) world.step();
    return {frame: presenter.lastFrame!, picker: colorPickerOf(world, field)!, world};
}

function contentOf(world: World, entity: Entity): UiContentBox {
    return measuredContentOf(world.entityManager, entity, new UiContentBox());
}

describe("UiCellPassSystem colour field and picker", () => {
    test("the field draws its swatch as coloured cells and its #rrggbb text after the gap", () => {
        const {frame} = renderOpenPicker();
        const swatch = [FIELD_X, FIELD_X + 1].map(x => frame.background[FIELD_Y * frame.width + x]);
        expect(swatch).toEqual([TextColor.packedRgb(RED) as number, TextColor.packedRgb(RED) as number]);
        const hex = Array.from({length: HEX_COLOR_COLUMNS}, (_, column) => String.fromCodePoint(frame.glyph[FIELD_Y * frame.width + HEX_LEFT + column])).join("");
        expect(hex).toBe("#ff0000");
    });

    test("the square draws two samples per cell as half-blocks, white to red along the top and black along the bottom", () => {
        const {frame, picker, world} = renderOpenPicker();
        const square = contentOf(world, picker.square);
        const left = square.left, top = square.top, right = left + square.width - 1, bottom = top + square.height - 1;
        expect(halvesAt(frame, left, top)[0]).toBe(quantised(0xFFFFFF));
        expect(halvesAt(frame, right, bottom)[1]).toBe(BLACK);
        const columns = Array.from({length: square.width}, (_, column) => halvesAt(frame, left + column, bottom)[1]);
        expect(columns).toEqual(columns.map(() => BLACK));
        const sampleAt =(halfRow: number): number => quantised(rgbOfHsv(RED_HUE,
            sampleFraction(SAMPLED_COLUMN, SAMPLES_ACROSS_A_CELL, square.width), 1 - sampleFraction(halfRow, HALF_ROWS_PER_CELL, square.height)));
        const topHalfRow = SAMPLED_ROW * HALF_ROWS_PER_CELL;
        expect(halvesAt(frame, left + SAMPLED_COLUMN, top + SAMPLED_ROW)).toEqual([sampleAt(topHalfRow), sampleAt(topHalfRow + 1)]);
    });

    test("the square marks the chosen colour with a contrasting ring next to it", () => {
        const {frame, picker, world} = renderOpenPicker();
        const square = contentOf(world, picker.square);
        const right = square.left + square.width - 1;
        expect([halvesAt(frame, right, square.top), halvesAt(frame, right - 1, square.top)]).toEqual([
            [quantised(RED), quantised(DEFAULT_COLOR_MARKER_LIGHT)],
            [quantised(DEFAULT_COLOR_MARKER_LIGHT), quantised(DEFAULT_COLOR_MARKER_LIGHT)],
        ]);
    });

    test("the hue strip runs red to red down its rows, with the chosen hue lined across it", () => {
        const {frame, picker, world} = renderOpenPicker();
        const strip = contentOf(world, picker.strip);
        const top = halvesAt(frame, strip.left, strip.top), bottom = halvesAt(frame, strip.left + strip.width - 1, strip.top + strip.height - 1);
        expect([top[0], bottom[1]]).toEqual([quantised(DEFAULT_COLOR_MARKER_LIGHT), quantised(RED)]);
        expect(top[1]).toBe(quantised(rgbOfHsv(sampleFraction(1, HALF_ROWS_PER_CELL, strip.height), 1, 1)));
    });
});
