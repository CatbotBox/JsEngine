import {describe, expect, test} from "../testing/harness";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {componentOf, labelled} from "../testing/uiTestRig";
import {World} from "../core";
import type {Component, ComponentCtor} from "../core";
import {UiButton} from "./controls/uiButton";
import {UiSlider} from "./controls/uiSlider";
import {UiToggle} from "./controls/uiToggle";
import {UiDropdown} from "./dropdown/uiDropdown";
import {UiDropdownState} from "./dropdown/uiDropdownState";
import {UiNumberField} from "./fields/uiNumberField";
import {UiFocusable} from "./input/uiFocusable";
import {UiInteractable} from "./input/uiInteractable";
import {UiBox} from "./node/uiBox";
import {UiLayout} from "./node/uiLayout";
import {UiRect} from "./node/uiRect";
import {UiState} from "./node/uiState";
import {UiText} from "./node/uiText";
import {UiTextField} from "./textField/uiTextField";
import {UiTextFieldState} from "./textField/uiTextFieldState";

const LABEL = "Volume";
const BUTTON_PARTS = [UiRect, UiState, UiBox, UiText, UiLayout, UiInteractable, UiFocusable];

function broughtBy(...components: readonly Component[]): {readonly missing: (parts: readonly ComponentCtor<Component>[]) => string[], readonly part: <T extends Component>(ctor: new () => T) => T} {
    const {entityManager} = new World({platform: new MemoryPlatform()});
    const entity = entityManager.createEntity("widget", components);
    return {missing: parts => parts.filter(part => !entityManager.hasComponent(entity, part)).map(part => part.name), part: ctor => componentOf(entityManager, entity, ctor)};
}

describe("widget components", () => {
    test("a button, toggle, slider or dropdown brings its box, label, layout, click and focus, and keeps a label the entity already has", () => {
        for (const [widget, ...parts] of [[new UiButton()], [new UiToggle(), UiButton], [new UiSlider(), UiButton], [new UiDropdown(), UiButton, UiDropdownState]] as const) {
            const brought = broughtBy(widget, labelled(LABEL));
            expect([widget.constructor.name, brought.missing([...BUTTON_PARTS, ...parts]), brought.part(UiText).text, brought.part(UiInteractable).click]).toEqual([widget.constructor.name, [], LABEL, true]);
        }
    });

    test("a number field brings a text field with its editing state, and keeps a text field the entity already has", () => {
        const brought = broughtBy(new UiNumberField(), Object.assign(new UiTextField(), {placeholder: LABEL}));
        expect([brought.missing([UiTextFieldState, UiRect, UiState]), brought.part(UiTextField).placeholder]).toEqual([[], LABEL]);
    });

    test("a new slider or number field runs over 0..100 in whole steps", () => {
        for (const {value, min, max, step, decimals} of [new UiSlider(), new UiNumberField()]) expect([value, min, max, step, decimals]).toEqual([0, 0, 100, 1, 0]);
    });
});
