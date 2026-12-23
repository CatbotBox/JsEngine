import {describe, expect, test} from "../../testing/harness";
import {FAKE_TEXT_METRICS, NARROW_ADVANCE, PLAIN_ADVANCE, WIDE_ADVANCE} from "../../testing/fakeTextMetrics";
import {drawnCommandsOf} from "../../testing/uiTestRig";
import {TextColor} from "../../rendering/textColor";
import type {UiTextAlign, UiTextOverflow} from "../layout/flexStyle";
import {UiContentBox} from "./uiContentBox";
import {UI_DRAW_FILL, UI_DRAW_FONT_TEXT, UiDrawList} from "./uiDrawList";
import {UiText} from "./uiText";
import {ELLIPSIS_CODE_POINT, emitText} from "./uiTextDraw";
import {HALF} from "../../math/units";

const CONTENT_LEFT = 3;
const CONTENT_WIDTH = 5;
const ELLIPSIS = String.fromCodePoint(ELLIPSIS_CODE_POINT);

function drawnRuns(value: string, overflow: UiTextOverflow, alignX: UiTextAlign, background: TextColor = TextColor.DEFAULT) {
    const list = new UiDrawList();
    list.textMetrics = FAKE_TEXT_METRICS;
    const content = Object.assign(new UiContentBox(), {left: CONTENT_LEFT, top: 0, width: CONTENT_WIDTH, height: 1});
    emitText(list, Object.assign(new UiText(), {text: value, overflow, alignX, background}), content);
    return drawnCommandsOf(list).map(({kind, x, width, text}) => ({kind, x, width, text}));
}

describe("emitText under proportional metrics", () => {
    test("an overflowing line keeps the glyphs that fit before the ellipsis by advance, then the ellipsis", () => {
        const fitted = "WW".length * WIDE_ADVANCE;
        expect(drawnRuns("WWWWW", "ellipsis", "start")).toEqual([{kind: UI_DRAW_FONT_TEXT, x: CONTENT_LEFT, width: fitted + PLAIN_ADVANCE, text: "WW" + ELLIPSIS}]);
        expect(drawnRuns("WWWWW", "ellipsis", "end")[0].x).toBe(CONTENT_LEFT + CONTENT_WIDTH - fitted - PLAIN_ADVANCE);
    });

    test("a clipped line keeps only whole glyphs that fit the width", () => {
        expect(drawnRuns("WWWWW", "clip", "start")[0]).toEqual({kind: UI_DRAW_FONT_TEXT, x: CONTENT_LEFT, width: "WWW".length * WIDE_ADVANCE, text: "WWW"});
    });

    test("alignment shares the fractional free space", () => {
        const width = "iii".length * NARROW_ADVANCE;
        expect(drawnRuns("iii", "clip", "center")[0].x).toBe(CONTENT_LEFT + (CONTENT_WIDTH - width) * HALF);
        expect(drawnRuns("iii", "clip", "end")[0].x).toBe(CONTENT_LEFT + CONTENT_WIDTH - width);
    });

    test("a background fills exactly the font run", () => {
        const runs = drawnRuns("iW", "clip", "start", TextColor.RED);
        expect(runs.map(run => [run.kind, run.x, run.width])).toEqual([[UI_DRAW_FILL, CONTENT_LEFT, NARROW_ADVANCE + WIDE_ADVANCE], [UI_DRAW_FONT_TEXT, CONTENT_LEFT, NARROW_ADVANCE + WIDE_ADVANCE]]);
    });
});
