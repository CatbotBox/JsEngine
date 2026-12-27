import {describe, expect, test} from "../../engine/testing/harness";
import {Color} from "../../engine/rendering/color";
import {SIX_BITS_PER_CHANNEL_MASK} from "../../engine/rendering/packedRgb";
import {TextColor} from "../../engine/rendering/textColor";
import {DEFAULT_COLOR_MARKER_LIGHT, rgbOfHsv, UiOffset} from "../../engine/ui";
import {sampleFraction} from "../../engine/ui/fields/uiColorPickerAxis";
import {OPEN_COLOR_PICKER_SYSTEMS, openPickerAt} from "../../engine/testing/uiColorPickerScene";
import {CellKind, NO_COLOR} from "./cellFrame";
import {CellScene, screenRows} from "./testing/cellScene";

const RED = Color.hex("#ff0000");
const BLACK = Color.hex("#000000");
const FIELD = Object.assign(new UiOffset(), {x: 1, y: 1});
const HALF_ROWS_PER_CELL = 2;

function quantised(rgb: Color): number {
    return rgb & SIX_BITS_PER_CHANNEL_MASK;
}

function renderOpenPicker() {
    const scene = new CellScene(48, 24, OPEN_COLOR_PICKER_SYSTEMS);
    const {square, strip} = openPickerAt(scene.world, FIELD, RED);
    const frame = scene.settle();
    const halvesAt = (x: number, y: number): readonly [top: number, bottom: number] => {
        const index = y * frame.width + x;
        if (frame.kind[index] === CellKind.Rgb) return [frame.rgb[index], frame.rgb[index]];
        return frame.kind[index] === CellKind.RgbSplit ? [frame.rgbTop[index], frame.rgb[index]] : [NO_COLOR, NO_COLOR];
    };
    return {frame, square: square(), strip: strip(), halvesAt};
}

describe("UiCellPassSystem colour field and picker", () => {
    test("the field draws its swatch as coloured cells and its #rrggbb text after the gap", () => {
        const {frame} = renderOpenPicker();
        expect([1, 2].map(x => frame.background[frame.width + x])).toEqual([TextColor.packedRgb(RED), TextColor.packedRgb(RED)]);
        expect(screenRows(frame)[1].trim()).toBe("#ff0000");
    });

    test("the square draws two samples per cell as half-blocks, white to red along the top and black along the bottom, with a ring around the chosen colour", () => {
        const {square: {left, top, width, height}, halvesAt} = renderOpenPicker();
        const right = left + width - 1, bottom = top + height - 1, ring = quantised(DEFAULT_COLOR_MARKER_LIGHT);
        const sampleAt = (halfRow: number) => quantised(rgbOfHsv(0, sampleFraction(1, 1, width), 1 - sampleFraction(halfRow, HALF_ROWS_PER_CELL, height)));
        expect([halvesAt(left, top)[0], halvesAt(left, bottom)[1], halvesAt(right, bottom)[1]]).toEqual([quantised(Color.hex("#ffffff")), BLACK, BLACK]);
        expect(halvesAt(left + 1, top + 2)).toEqual([sampleAt(4), sampleAt(5)]);
        expect([halvesAt(right, top), halvesAt(right - 1, top)]).toEqual([[quantised(RED), ring], [ring, ring]]);
    });

    test("the hue strip runs red to red down its rows, with the chosen hue lined across it", () => {
        const {strip: {left, top, width, height}, halvesAt} = renderOpenPicker();
        expect(halvesAt(left, top)).toEqual([quantised(DEFAULT_COLOR_MARKER_LIGHT), quantised(rgbOfHsv(sampleFraction(1, HALF_ROWS_PER_CELL, height), 1, 1))]);
        expect(halvesAt(left + width - 1, top + height - 1)[1]).toBe(quantised(RED));
    });
});
