import {describe, expect, test} from "../../testing/harness";
import {TextColor} from "../../rendering/textColor";
import {ASCII_PIXEL_FONT} from "../../rendering/text/asciiPixelFont";
import {lineWidthUnits} from "../text/textColumns";
import {COLUMN_METRICS} from "../text/textMetrics";
import {UiSlider} from "./uiSlider";
import {UiSliderTheme} from "./uiSliderTheme";
import {
    SLIDER_LABEL_GAP_COLUMNS,
    sliderFillColor,
    sliderLeadingColumns,
    sliderThumbColor,
    sliderThumbColumn,
    sliderTrackColor,
    sliderTrackColumns,
    sliderValueAtColumn,
    sliderWidthColumns,
    UI_SLIDER_GLYPHS,
} from "./uiSliderTrack";

const LABEL = "Volume";
const TRACK_COLUMNS = 9;
const CAP_COLUMNS = 2;
const LAST_COLUMN = TRACK_COLUMNS - 1;
const PAST_TRACK = 3;
const FRACTIONAL_TRACK_COLUMNS = 6.7;
const NO_TRACK_COLUMNS = 0;

function slider(fields: Partial<UiSlider>): UiSlider {
    return Object.assign(new UiSlider(), fields);
}

function style(fields: Partial<UiSliderTheme>): UiSliderTheme {
    return Object.assign(new UiSliderTheme(), fields);
}

describe("slider tracks", () => {
    test("every track glyph is one column the pixel font draws, and the caps add one column each side", () => {
        const glyphs = Object.values(UI_SLIDER_GLYPHS);
        expect(glyphs.map(glyph => lineWidthUnits(glyph, COLUMN_METRICS))).toEqual(glyphs.map(() => 1));
        expect(glyphs.filter(glyph => !ASCII_PIXEL_FONT.hasGlyph(glyph.codePointAt(0)!))).toEqual([]);
        expect(sliderWidthColumns(TRACK_COLUMNS)).toBe(TRACK_COLUMNS + CAP_COLUMNS);
    });

    test("the leading columns hold the whole track and, before a label, one gap column", () => {
        expect([sliderLeadingColumns(TRACK_COLUMNS, LABEL), sliderLeadingColumns(TRACK_COLUMNS, "")])
            .toEqual([TRACK_COLUMNS + CAP_COLUMNS + SLIDER_LABEL_GAP_COLUMNS, TRACK_COLUMNS + CAP_COLUMNS]);
    });

    test("the theme's track width is whole columns and never below one", () => {
        expect([sliderTrackColumns(style({trackColumns: FRACTIONAL_TRACK_COLUMNS})), sliderTrackColumns(style({trackColumns: NO_TRACK_COLUMNS}))]).toEqual([6, 1]);
    });

    test("the thumb sits at the value's place along the track, at the ends for the minimum and maximum and for values past them", () => {
        const lives = (value: number) => sliderThumbColumn(slider({value, min: 1, max: 9}), TRACK_COLUMNS);
        expect([lives(1), lives(5), lives(9), lives(-4), lives(40)]).toEqual([0, 4, LAST_COLUMN, 0, LAST_COLUMN]);
        expect(sliderThumbColumn(slider({value: 3, min: 3, max: 3}), TRACK_COLUMNS)).toBe(0);
    });

    test("a column maps back onto a snapped value that puts the thumb on that column, and columns past the track clamp", () => {
        const lives = slider({min: 1, max: 9, step: 1});
        const values = Array.from({length: TRACK_COLUMNS}, (_, column) => sliderValueAtColumn(lives, column, TRACK_COLUMNS));
        expect(values).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
        expect(values.map(value => sliderThumbColumn(Object.assign(lives, {value}), TRACK_COLUMNS))).toEqual(Array.from({length: TRACK_COLUMNS}, (_, column) => column));
        expect([sliderValueAtColumn(lives, -PAST_TRACK, TRACK_COLUMNS), sliderValueAtColumn(lives, LAST_COLUMN + PAST_TRACK, TRACK_COLUMNS)]).toEqual([1, 9]);
        expect(sliderValueAtColumn(slider({min: 0, max: 1, step: 0.25, decimals: 2}), 4, TRACK_COLUMNS)).toBe(0.5);
        expect(sliderValueAtColumn(lives, LAST_COLUMN, 1)).toBe(1);
    });

    test("a slider's own colours win over the theme's, and a default theme colour follows the label", () => {
        const theme = style({fillColor: TextColor.DEFAULT, trackColor: TextColor.BLUE, thumbColor: TextColor.WHITE});
        const label = TextColor.BRIGHT_CYAN;
        expect([sliderFillColor(slider({}), theme, label), sliderTrackColor(slider({}), theme, label), sliderThumbColor(slider({}), theme, label)])
            .toEqual([label, TextColor.BLUE, TextColor.WHITE]);
        const own = slider({fillColor: TextColor.GREEN, trackColor: TextColor.RED, thumbColor: TextColor.YELLOW});
        expect([sliderFillColor(own, theme, label), sliderTrackColor(own, theme, label), sliderThumbColor(own, theme, label)])
            .toEqual([TextColor.GREEN, TextColor.RED, TextColor.YELLOW]);
    });
});
