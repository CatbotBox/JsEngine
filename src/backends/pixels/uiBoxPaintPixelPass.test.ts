import {describe, expect, test} from "../../engine/testing/harness";
import {MemoryPlatform} from "../../engine/testing/memoryPlatform";
import {World} from "../../engine/core/world";
import type {Component, EntityManager} from "../../engine/core";
import {Camera} from "../../engine/rendering/camera";
import {TextColor} from "../../engine/rendering/textColor";
import {boxPaintOf, installUiBoxPaint} from "../../engine/ui/boxPaint";
import type {UiBoxPaintRule} from "../../engine/ui/boxPaint";
import {UiBox} from "../../engine/ui/node/uiBox";
import {UiOffset} from "../../engine/ui/node/uiOffset";
import {UiSize} from "../../engine/ui/node/uiSize";
import {UI_STATE_FOCUSED, UI_STATE_HOVERED, UiState} from "../../engine/ui/node/uiState";
import {UiText} from "../../engine/ui/node/uiText";
import {MemoryPixelPresenter} from "./memoryPixelPresenter";
import {RGBA_BYTES_PER_PIXEL} from "./pixelFrame";
import type {PixelFrame} from "./pixelFrame";
import {installPixelsBackend} from "./pixelsBackend";
import {PIXELS_UI_PASSES} from "./uiPixelPassSystem";

const SIZE = {widthPx: 240, heightPx: 160};
const UNIT_WIDTH_PX = 8, UNIT_HEIGHT_PX = 16;
const SETTLE_STEPS = 3;
const RED_SHIFT = 16, GREEN_SHIFT = 8;
const BOX_X = 2, BOX_Y = 1, BOX_WIDTH = 10, BOX_HEIGHT = 3;
const LEFT_PX = BOX_X * UNIT_WIDTH_PX, TOP_PX = BOX_Y * UNIT_HEIGHT_PX;
const RIGHT_PX = LEFT_PX + BOX_WIDTH * UNIT_WIDTH_PX, BOTTOM_PX = TOP_PX + BOX_HEIGHT * UNIT_HEIGHT_PX;
const MIDDLE_X = (LEFT_PX + RIGHT_PX) / 2, MIDDLE_Y = (TOP_PX + BOTTOM_PX) / 2;
const FILL_RGB = 0x203040, LINE_RGB = 0x4fa3f7, FOCUS_RGB = 0xff8000, HOVER_RGB = 0x00ff00, DIM_RGB = 0x000000;
const CORNER_RADIUS_UNITS = 1;
const HALF_OPACITY = 0.5;
const HALF_DIMMED_FILL_RGB = 0x101820;
const BACKGROUND_RGB = 0x000000;
const THICK_PX = 2;

function rgbAt(frame: PixelFrame, x: number, y: number): number {
    const i = (y * frame.widthPx + x) * RGBA_BYTES_PER_PIXEL;
    return (frame.rgba[i] << RED_SHIFT) | (frame.rgba[i + 1] << GREEN_SHIFT) | frame.rgba[i + 2];
}

function placedBox(fields: Partial<UiBox> = {}): Component[] {
    return [
        Object.assign(new UiBox(), {background: TextColor.packedRgb(FILL_RGB)}, fields),
        Object.assign(new UiSize(), {widthMode: "fixed", width: BOX_WIDTH, heightMode: "fixed", height: BOX_HEIGHT}),
        Object.assign(new UiOffset(), {x: BOX_X, y: BOX_Y}),
    ];
}

function render(build: (entityManager: EntityManager) => void, rules: readonly UiBoxPaintRule[] = []): PixelFrame {
    const presenter = new MemoryPixelPresenter(SIZE);
    const world = new World({platform: new MemoryPlatform()});
    installPixelsBackend(world, presenter, PIXELS_UI_PASSES);
    installUiBoxPaint(world, rules);
    world.entityManager.createEntity("camera", [new Camera()]);
    build(world.entityManager);
    for (let step = 0; step < SETTLE_STEPS; step++) world.step();
    return presenter.lastFrame!;
}

function outlined(fields: Parameters<typeof boxPaintOf>[0]): (entityManager: EntityManager) => void {
    return em => em.createEntity("box", [...placedBox(), boxPaintOf(fields)]);
}

describe("box paint on the pixels backend", () => {
    test("a hairline on every edge is one framebuffer pixel at the node's edge, the inside keeps the box background", () => {
        const frame = render(outlined({hairlineEdges: "all", hairlineColor: TextColor.packedRgb(LINE_RGB)}));
        expect([rgbAt(frame, LEFT_PX, MIDDLE_Y), rgbAt(frame, RIGHT_PX - 1, MIDDLE_Y), rgbAt(frame, MIDDLE_X, TOP_PX), rgbAt(frame, MIDDLE_X, BOTTOM_PX - 1)]).toEqual([LINE_RGB, LINE_RGB, LINE_RGB, LINE_RGB]);
        expect([rgbAt(frame, LEFT_PX + 1, MIDDLE_Y), rgbAt(frame, MIDDLE_X, TOP_PX + 1), rgbAt(frame, MIDDLE_X, MIDDLE_Y)]).toEqual([FILL_RGB, FILL_RGB, FILL_RGB]);
    });

    test("a single edge draws only that side, as thick as asked", () => {
        const frame = render(outlined({hairlineEdges: "bottom", hairlinePx: THICK_PX, hairlineColor: TextColor.packedRgb(LINE_RGB)}));
        expect([rgbAt(frame, MIDDLE_X, BOTTOM_PX - 1), rgbAt(frame, MIDDLE_X, BOTTOM_PX - THICK_PX), rgbAt(frame, MIDDLE_X, BOTTOM_PX - THICK_PX - 1)]).toEqual([LINE_RGB, LINE_RGB, FILL_RGB]);
        expect([rgbAt(frame, LEFT_PX, MIDDLE_Y), rgbAt(frame, MIDDLE_X, TOP_PX)]).toEqual([FILL_RGB, FILL_RGB]);
    });

    test("rounded corners follow the box's corner radius and leave the corner pixel to what is behind", () => {
        const frame = render(em => em.createEntity("box", [...placedBox({cornerRadius: CORNER_RADIUS_UNITS}), boxPaintOf({hairlineEdges: "all", hairlineColor: TextColor.packedRgb(LINE_RGB)})]));
        expect(rgbAt(frame, LEFT_PX, TOP_PX)).toBe(BACKGROUND_RGB);
        expect(rgbAt(frame, LEFT_PX, MIDDLE_Y)).toBe(LINE_RGB);
        expect(rgbAt(frame, LEFT_PX + CORNER_RADIUS_UNITS * UNIT_WIDTH_PX, TOP_PX)).toBe(LINE_RGB);
    });

    test("without its own colour the hairline takes the box's border colour for the node's state", () => {
        const frame = render(em => em.createEntity("box", [
            ...placedBox({borderColor: TextColor.packedRgb(LINE_RGB), hoveredBorderColor: TextColor.packedRgb(HOVER_RGB)}),
            Object.assign(new UiState(), {bits: UI_STATE_HOVERED}),
            boxPaintOf({hairlineEdges: "all"}),
        ]));
        expect(rgbAt(frame, LEFT_PX, MIDDLE_Y)).toBe(HOVER_RGB);
    });

    test("the focused colour wins whenever the node has focus, from the pointer or the keyboard", () => {
        const frame = render(em => em.createEntity("box", [
            ...placedBox(),
            Object.assign(new UiState(), {bits: UI_STATE_FOCUSED}),
            boxPaintOf({hairlineEdges: "all", hairlineColor: TextColor.packedRgb(LINE_RGB), focusedHairlineColor: TextColor.packedRgb(FOCUS_RGB)}),
        ]));
        expect(rgbAt(frame, LEFT_PX, MIDDLE_Y)).toBe(FOCUS_RGB);
    });

    test("a translucent fill blends over what is already drawn", () => {
        const frame = render(outlined({fillColor: TextColor.packedRgb(DIM_RGB), fillOpacity: HALF_OPACITY}));
        expect(rgbAt(frame, MIDDLE_X, MIDDLE_Y)).toBe(HALF_DIMMED_FILL_RGB);
    });

    test("rules paint every node with a component type, the first matching rule wins and a node's own paint beats them", () => {
        const lineRule = {type: UiText, paint: boxPaintOf({hairlineEdges: "all", hairlineColor: TextColor.packedRgb(LINE_RGB)})};
        const hoverRule = {type: UiOffset, paint: boxPaintOf({hairlineEdges: "all", hairlineColor: TextColor.packedRgb(HOVER_RGB)})};
        const ruled = render(em => em.createEntity("box", [...placedBox(), new UiText()]), [lineRule, hoverRule]);
        const own = render(em => em.createEntity("box", [...placedBox(), new UiText(), boxPaintOf({hairlineEdges: "top", hairlineColor: TextColor.packedRgb(FOCUS_RGB)})]), [lineRule]);
        expect(rgbAt(ruled, LEFT_PX, MIDDLE_Y)).toBe(LINE_RGB);
        expect([rgbAt(own, MIDDLE_X, TOP_PX), rgbAt(own, LEFT_PX, MIDDLE_Y)]).toEqual([FOCUS_RGB, FILL_RGB]);
    });

    test("the default hairline colour on a box without a border colour draws nothing", () => {
        const frame = render(outlined({hairlineEdges: "all"}));
        expect(rgbAt(frame, LEFT_PX, MIDDLE_Y)).toBe(FILL_RGB);
    });
});
