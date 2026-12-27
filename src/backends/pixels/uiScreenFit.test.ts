import {describe, expect, test} from "../../engine/testing/harness";
import {Color} from "../../engine/rendering/color";
import {ScreenSize} from "../../engine/rendering/screenSize";
import {TextColor} from "../../engine/rendering/textColor";
import {resolveTextColorRgb} from "../../engine/rendering/textColorPalette";
import {UI_INPUT_SYSTEMS, UI_SCREEN_FIT_SYSTEMS, UiOffset, UiScreenFit, UiState} from "../../engine/ui";
import {UiInteractable} from "../../engine/ui/input/uiInteractable";
import {componentOf, fixedSize, pointerAt, stepWith} from "../../engine/testing/uiTestRig";
import {filled} from "../../engine/testing/uiWidgetScenes";
import {boundsOf} from "./testing/pixelFrames";
import {PixelScene} from "./testing/pixelScene";

describe("UiScreenFit on the pixels backend", () => {
    test("the UI is drawn at the fitted scale and the pointer hits exactly where it is drawn", () => {
        const scene = new PixelScene({size: {widthPx: 1280, heightPx: 768}, systems: [...UI_INPUT_SYSTEMS, ...UI_SCREEN_FIT_SYSTEMS]}), em = scene.entityManager;
        const fit = scene.world.resources.insert(new UiScreenFit());
        const button = em.createEntity("button", [new UiOffset(), fixedSize(4, 1), filled(TextColor.BLUE), new UiInteractable()]);
        const frame = scene.settle(), {x, y} = componentOf(em, scene.camera, ScreenSize);
        expect([x, y, fit.fittedScale]).toEqual([160, 48, 2]);
        expect(boundsOf(frame, resolveTextColorRgb(TextColor.BLUE, Color.BLACK))).toEqual({left: 0, top: 0, right: 64, bottom: 32, pixels: 64 * 32});
        const hoveredAt = (pointerX: number, pointerY: number) => {
            stepWith(scene.world, [pointerAt("pointerMove", pointerX, pointerY)]);
            return componentOf(em, button, UiState).hovered;
        };
        expect([hoveredAt(0.5, 0.5), hoveredAt(6, 1.5), hoveredAt(7.9, 1.9), hoveredAt(8.1, 0.5), hoveredAt(1, 2.1)]).toEqual([true, true, true, false, false]);
    });
});
