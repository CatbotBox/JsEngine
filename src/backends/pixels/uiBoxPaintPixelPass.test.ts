import {describe, expect, test} from "../../engine/testing/harness";
import type {Component} from "../../engine/core";
import {Color} from "../../engine/rendering/color";
import {TextColor} from "../../engine/rendering/textColor";
import {UiBox, UiOffset, UiText} from "../../engine/ui";
import {boxPaintOf, installUiBoxPaint} from "../../engine/ui/boxPaint";
import type {UiBoxPaintRule} from "../../engine/ui/boxPaint";
import {UI_STATE_FOCUSED, UI_STATE_HOVERED, UiState} from "../../engine/ui/node/uiState";
import {fixedSize} from "../../engine/testing/uiTestRig";
import {offsetBy} from "../../engine/testing/uiWidgetScenes";
import type {PixelFrame} from "./pixelFrame";
import {rgbAt} from "./testing/pixelFrames";
import {PixelScene} from "./testing/pixelScene";

const LEFT = 16, TOP = 16, RIGHT = 96, BOTTOM = 64;
const MIDDLE_X = 56, MIDDLE_Y = 40;
const FILL = Color.hex("#203040"), LINE = Color.hex("#4fa3f7"), FOCUS = Color.hex("#ff8000"), HOVER = Color.hex("#00ff00");
const LINE_COLOR = TextColor.packedRgb(LINE);

function render(box: Partial<UiBox>, components: readonly Component[], rules: readonly UiBoxPaintRule[] = []): PixelFrame {
    const scene = new PixelScene();
    installUiBoxPaint(scene.world, rules);
    scene.entityManager.createEntity("box", [Object.assign(new UiBox(), {background: TextColor.packedRgb(FILL)}, box), fixedSize(10, 3), offsetBy(2, 1), ...components]);
    return scene.settle();
}

function edgesOf(frame: PixelFrame): number[] {
    return [rgbAt(frame, LEFT, MIDDLE_Y), rgbAt(frame, MIDDLE_X, TOP), rgbAt(frame, RIGHT - 1, MIDDLE_Y), rgbAt(frame, MIDDLE_X, BOTTOM - 1)];
}

function inState(bits: number): UiState {
    return Object.assign(new UiState(), {bits});
}

describe("box paint on the pixels backend", () => {
    test("a hairline is one framebuffer pixel on every edge, or as thick as asked on the edges asked for, the inside keeping the box background", () => {
        const all = render({}, [boxPaintOf({hairlineEdges: "all", hairlineColor: LINE_COLOR})]);
        expect(edgesOf(all)).toEqual([LINE, LINE, LINE, LINE]);
        expect([rgbAt(all, LEFT + 1, MIDDLE_Y), rgbAt(all, MIDDLE_X, TOP + 1), rgbAt(all, MIDDLE_X, MIDDLE_Y)]).toEqual([FILL, FILL, FILL]);
        const bottom = render({}, [boxPaintOf({hairlineEdges: "bottom", hairlinePx: 2, hairlineColor: LINE_COLOR})]);
        expect([edgesOf(bottom), rgbAt(bottom, MIDDLE_X, BOTTOM - 2), rgbAt(bottom, MIDDLE_X, BOTTOM - 3)]).toEqual([[FILL, FILL, FILL, LINE], LINE, FILL]);
    });

    test("rounded corners follow the box's corner radius and leave the corner pixel to what is behind", () => {
        const frame = render({cornerRadius: 1}, [boxPaintOf({hairlineEdges: "all", hairlineColor: LINE_COLOR})]);
        expect([rgbAt(frame, LEFT, TOP), rgbAt(frame, LEFT + 8, TOP), rgbAt(frame, LEFT, MIDDLE_Y)]).toEqual([0, LINE, LINE]);
    });

    test("the hairline takes its focused colour on a focused node, its own colour otherwise, the box's border colour for the state without one, and nothing without either", () => {
        const lineOf = (box: Partial<UiBox>, state: number, fields: Parameters<typeof boxPaintOf>[0]) => edgesOf(render(box, [inState(state), boxPaintOf({hairlineEdges: "all", ...fields})]))[0];
        expect(lineOf({}, UI_STATE_FOCUSED, {hairlineColor: LINE_COLOR, focusedHairlineColor: TextColor.packedRgb(FOCUS)})).toBe(FOCUS);
        expect(lineOf({borderColor: LINE_COLOR, hoveredBorderColor: TextColor.packedRgb(HOVER)}, UI_STATE_HOVERED, {})).toBe(HOVER);
        expect(lineOf({}, 0, {})).toBe(FILL);
    });

    test("a translucent fill blends over what is already drawn", () => {
        expect(rgbAt(render({}, [boxPaintOf({fillColor: TextColor.hex("#000000"), fillOpacity: 0.5})]), MIDDLE_X, MIDDLE_Y)).toBe(Color.hex("#101820"));
    });

    test("rules paint every node with a component type, the first matching rule wins and a node's own paint beats them", () => {
        const paintedWith = (rgb: Color) => boxPaintOf({hairlineEdges: "all", hairlineColor: TextColor.packedRgb(rgb)});
        const rules = [{type: UiText, paint: paintedWith(LINE)}, {type: UiOffset, paint: paintedWith(HOVER)}];
        expect(edgesOf(render({}, [new UiText()], rules))).toEqual([LINE, LINE, LINE, LINE]);
        expect(edgesOf(render({}, [new UiText(), boxPaintOf({hairlineEdges: "top", hairlineColor: TextColor.packedRgb(FOCUS)})], rules))).toEqual([FILL, FOCUS, FILL, FILL]);
    });
});
