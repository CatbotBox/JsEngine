import {describe, expect, test} from "../../engine/testing/harness";
import type {Entity, EntityManager} from "../../engine/core";
import {Color} from "../../engine/rendering/color";
import {TextColor} from "../../engine/rendering/textColor";
import {resolveTextColorRgb} from "../../engine/rendering/textColorPalette";
import {UI_INPUT_SYSTEMS, UiLayout, UiState} from "../../engine/ui";
import {attachChildren, componentOf, fixedSize, pointerAt, scaled, stepWith} from "../../engine/testing/uiTestRig";
import {filled, offsetBy, startLayout} from "../../engine/testing/uiWidgetScenes";
import {rgbAt} from "./testing/pixelFrames";
import {PixelScene} from "./testing/pixelScene";

const UNIT_WIDTH_PX = 8, UNIT_HEIGHT_PX = 16;
const PROBES_PX = Array.from({length: 113}, (_, step) => 8 + step / 2);
const PROBE_ACROSS_PX = 30;
const RED_RGB = resolveTextColorRgb(TextColor.RED, Color.BLACK);
const CLIPPED = true;

function hoveredColumns(createBox: (entityManager: EntityManager, root: Entity) => Entity): number[] {
    const scene = new PixelScene({systems: UI_INPUT_SYSTEMS}), em = scene.entityManager;
    const box = createBox(em, em.createEntity("root", [scaled(1.5), new UiLayout()]));
    scene.settle();
    const hoveredIfDrawnAt = (xPx: number, yPx: number): boolean => {
        stepWith(scene.world, [pointerAt("pointerMove", xPx / UNIT_WIDTH_PX, yPx / UNIT_HEIGHT_PX)]);
        const {hovered} = componentOf(em, box, UiState);
        expect([xPx, yPx, hovered]).toEqual([xPx, yPx, rgbAt(scene.frame(), Math.floor(xPx), Math.floor(yPx)) === RED_RGB]);
        return hovered;
    };
    expect(PROBES_PX.filter(yPx => hoveredIfDrawnAt(PROBE_ACROSS_PX, yPx)).length).toBeGreaterThan(0);
    return PROBES_PX.filter(xPx => hoveredIfDrawnAt(xPx, PROBE_ACROSS_PX));
}

describe("UI pointer hits on the pixels backend", () => {
    test("a box at fractional units is hit exactly on the pixels it fills, an exact edge belonging to the pixel after it", () => {
        expect(hoveredColumns((em, root) => {
            const box = em.createEntity("box", [offsetBy(1.3, 0.7), fixedSize(2.4, 1.6), filled(TextColor.RED)]);
            attachChildren(em, root, [box]);
            return box;
        })).toEqual(PROBES_PX.filter(xPx => xPx >= 16 && xPx < 44));
    });

    test("a fractional clip rect is hit exactly where it lets the box's pixels through", () => {
        const columns = hoveredColumns((em, root) => {
            const clipper = em.createEntity("clipper", [offsetBy(1.1, 0.9), fixedSize(1.7, 1.2), startLayout(CLIPPED)]);
            const box = em.createEntity("box", [offsetBy(-1, -1), fixedSize(6, 6), filled(TextColor.RED)]);
            attachChildren(em, root, [clipper]);
            attachChildren(em, clipper, [box]);
            return box;
        });
        expect(columns).toEqual(PROBES_PX.filter(xPx => xPx >= 13 && xPx < 34));
    });
});
