import {describe, expect, test} from "../../testing/harness";
import {MemoryPlatform} from "../../testing/memoryPlatform";
import {World} from "../../core";
import {TextColor} from "../../rendering/textColor";
import {UiBox} from "../node/uiBox";
import {UiButton} from "./uiButton";
import {UiFocusable} from "../input/uiFocusable";
import {UiInteractable} from "../input/uiInteractable";
import {UiLayout} from "../node/uiLayout";
import {DEFAULT_NUMBER_MAX} from "../fields/uiNumberValue";
import {UiRect} from "../node/uiRect";
import {UiSlider} from "./uiSlider";
import {UiState} from "../node/uiState";
import {UiText} from "../node/uiText";

const LABEL = "Volume";

describe("UiSlider", () => {
    test("a slider brings a button with its box, label, layout, pointer and focus parts, and keeps a label the entity already has", () => {
        const world = new World({platform: new MemoryPlatform()});
        const entityManager = world.entityManager;
        const slider = entityManager.createEntity("volume", [new UiSlider(), Object.assign(new UiText(), {text: LABEL})]);
        const brought = [UiButton, UiRect, UiState, UiBox, UiText, UiLayout, UiInteractable, UiFocusable];
        expect(brought.filter(ctor => !entityManager.hasComponent(slider, ctor)).map(ctor => ctor.name)).toEqual([]);
        expect(entityManager.getComponent<UiText>(slider, UiText)?.text).toBe(LABEL);
    });

    test("a new slider runs over 0..100 in whole steps and takes its colours from the theme", () => {
        const slider = new UiSlider();
        expect([slider.value, slider.min, slider.max, slider.step, slider.decimals]).toEqual([0, 0, DEFAULT_NUMBER_MAX, 1, 0]);
        expect([slider.fillColor, slider.trackColor, slider.thumbColor].every(color => TextColor.isDefault(color))).toBe(true);
    });
});
