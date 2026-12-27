import {describe, expect, test} from "../../engine/testing/harness";
import {Color} from "../../engine/rendering/color";
import {TextColor} from "../../engine/rendering/textColor";
import {createOverlay, createWorldViewScene, RecordingWorldViewSource} from "../../engine/testing/worldViewScene";
import type {ShownSize} from "../../engine/testing/worldViewScene";
import {CellKind, NO_COLOR} from "./cellFrame";
import type {CellFrame} from "./cellFrame";
import {cellAt, CellScene, screenArea} from "./testing/cellScene";
import {CELLS_UI_PASSES} from "./uiCellPassSystem";
import {CELLS_UI_WORLD_VIEW_PASSES} from "./uiWorldViewCellPassSystem";

const VIEW_UNITS: ShownSize = {width: 8, height: 4};
const WIDE_PANEL_UNITS: ShownSize = {width: 20, height: 6};
const RGB = Color.hex("#336699"), TOP_RGB = Color.hex("#112233");
const LETTERS = "ABCDEFGH";

function viewFrame(width: number): CellFrame {
    const cells = width * VIEW_UNITS.height;
    const rowOf = (index: number) => Math.floor(index / width);
    const inRow = (values: readonly number[]) => (_: unknown, index: number) => values[rowOf(index)];
    return {
        width, height: VIEW_UNITS.height,
        kind: Uint8Array.from({length: cells}, inRow([CellKind.Text, CellKind.Rgb, CellKind.RgbSplit, CellKind.Background])),
        glyph: Uint32Array.from({length: cells}, (_, index) => LETTERS.codePointAt(index % width)!),
        foreground: new Uint32Array(cells).fill(TextColor.YELLOW), background: new Uint32Array(cells).fill(TextColor.RED),
        rgb: Int32Array.from({length: cells}, inRow([NO_COLOR, RGB, NO_COLOR, NO_COLOR])), rgbTop: new Int32Array(cells).fill(TOP_RGB),
        backgroundStyle: {glyph: ".".codePointAt(0)!, foreground: TextColor.GREEN, background: TextColor.BLUE},
    };
}

function render(source: RecordingWorldViewSource, frameWidth: number, panelUnits: ShownSize, overlayUnitsOrNone?: ShownSize): CellFrame {
    const scene = new CellScene(40, 12, [], [...CELLS_UI_PASSES, ...CELLS_UI_WORLD_VIEW_PASSES]);
    source.present(viewFrame(frameWidth));
    createWorldViewScene(scene.entityManager, source, VIEW_UNITS, panelUnits);
    if (overlayUnitsOrNone !== undefined) createOverlay(scene.entityManager, overlayUnitsOrNone, TextColor.MAGENTA);
    return scene.settle();
}

describe("UiWorldView on the cells backend", () => {
    test("reports its laid-out size in cells and copies every kind of cell of the newest frame into its rect", () => {
        const source = new RecordingWorldViewSource();
        const frame = render(source, VIEW_UNITS.width, WIDE_PANEL_UNITS);
        expect([source.shown, source.framesShown > 0]).toEqual([VIEW_UNITS, true]);
        expect(screenArea(frame, 0, 0, 9, 1)).toEqual([`${LETTERS} `]);
        expect(cellAt(frame, 0, 0)).toEqual({glyph: "A", foreground: TextColor.YELLOW, background: TextColor.RED, kind: CellKind.Text});
        const rgbRow = frame.width, splitRow = 2 * frame.width;
        expect([frame.rgb[rgbRow], frame.kind[splitRow], frame.rgbTop[splitRow], frame.rgb[splitRow]]).toEqual([RGB, CellKind.RgbSplit, TOP_RGB, NO_COLOR]);
        expect(cellAt(frame, 0, 3)).toEqual({glyph: ".", foreground: TextColor.GREEN, background: TextColor.BLUE, kind: CellKind.Text});
    });

    test("is clipped like other UI content, copies only what a smaller frame covers, and is drawn over by UI after it", () => {
        const source = new RecordingWorldViewSource();
        expect(screenArea(render(source, VIEW_UNITS.width, {width: 5, height: 6}), 0, 0, 8, 1)).toEqual(["ABCDE   "]);
        expect(source.shown).toEqual(VIEW_UNITS);
        expect(screenArea(render(source, 2, WIDE_PANEL_UNITS), 0, 0, 8, 1)).toEqual(["AB      "]);
        const covered = render(source, VIEW_UNITS.width, WIDE_PANEL_UNITS, {width: 2, height: 1});
        expect([screenArea(covered, 0, 0, 8, 1), cellAt(covered, 0, 0).background]).toEqual([["  CDEFGH"], TextColor.MAGENTA]);
    });
});
