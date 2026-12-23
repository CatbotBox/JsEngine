import {describe, expect, test} from "../../engine/testing/harness";
import {TextColor} from "../../engine/rendering/textColor";
import {UI_INPUT_SYSTEMS, UiLayout, UiState} from "../../engine/ui";
import {attachChildren, componentOf, fixedSize, pointerAt, scaled, stepWith} from "../../engine/testing/uiTestRig";
import {filled, offsetBy} from "../../engine/testing/uiWidgetScenes";
import {cellAt, CellScene} from "./testing/cellScene";

const PROBE_STEP_CELLS = 0.25;
const PROBE_TO_CELLS = 6;
const PROBE_ACROSS_X = 2.5, PROBE_ACROSS_Y = 1.5;

describe("UI pointer hits on the cells backend", () => {
    test("a box at fractional units is hit on exactly the cells it fills, fractional pointer positions included", () => {
        const scene = new CellScene(30, 10, UI_INPUT_SYSTEMS), em = scene.entityManager;
        const box = em.createEntity("box", [offsetBy(1.5, 0.5), fixedSize(2.5, 1.5), filled(TextColor.RED)]);
        attachChildren(em, em.createEntity("root", [scaled(1.5), new UiLayout()]), [box]);
        scene.settle();
        const hoveredIfDrawnAt = (x: number, y: number): boolean => {
            stepWith(scene.world, [pointerAt("pointerMove", x, y)]);
            const {hovered} = componentOf(em, box, UiState);
            expect([x, y, hovered]).toEqual([x, y, cellAt(scene.frame(), Math.floor(x), Math.floor(y)).background === TextColor.RED]);
            return hovered;
        };
        const probed = Array.from({length: PROBE_TO_CELLS / PROBE_STEP_CELLS + 1}, (_, step) => step * PROBE_STEP_CELLS);
        expect(probed.filter(x => hoveredIfDrawnAt(x, PROBE_ACROSS_Y))).toEqual([2, 2.25, 2.5, 2.75, 3, 3.25, 3.5, 3.75]);
        expect(probed.filter(y => hoveredIfDrawnAt(PROBE_ACROSS_X, y))).toEqual([1, 1.25, 1.5, 1.75]);
    });
});
