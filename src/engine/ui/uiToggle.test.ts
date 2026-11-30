import {describe, expect, test} from "../testing/harness";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {World} from "../core";
import {TextColor} from "../rendering/textColor";
import {UiBox} from "./uiBox";
import {UiButton} from "./uiButton";
import {UiFocusable} from "./uiFocusable";
import {UiInteractable} from "./uiInteractable";
import {UiLayout} from "./uiLayout";
import {UiRect} from "./uiRect";
import {UiState} from "./uiState";
import {UiText} from "./uiText";
import {INHERIT_THEME_LOOK, UiToggle} from "./uiToggle";

const LABEL = "Sound";

describe("UiToggle", () => {
    test("a toggle brings a button with its box, label, layout, click and focus, and keeps a label the entity already has", () => {
        const world = new World({platform: new MemoryPlatform()});
        const entityManager = world.entityManager;
        const toggle = entityManager.createEntity("sound", [new UiToggle(), Object.assign(new UiText(), {text: LABEL})]);
        const brought = [UiButton, UiRect, UiState, UiBox, UiText, UiLayout, UiInteractable, UiFocusable];
        expect(brought.filter(ctor => !entityManager.hasComponent(toggle, ctor)).map(ctor => ctor.name)).toEqual([]);
        expect(entityManager.getComponent<UiText>(toggle, UiText)?.text).toBe(LABEL);
    });

    test("a new toggle is off and takes its look and indicator colours from the theme", () => {
        const toggle = new UiToggle();
        expect([toggle.on, toggle.look, TextColor.isDefault(toggle.onColor), TextColor.isDefault(toggle.offColor)]).toEqual([false, INHERIT_THEME_LOOK, true, true]);
    });
});
