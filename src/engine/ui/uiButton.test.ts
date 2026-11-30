import {describe, expect, test} from "../testing/harness";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {World} from "../core";
import {UiBox} from "./uiBox";
import {INHERIT_THEME_BORDER, UiButton} from "./uiButton";
import {UiFocusable} from "./uiFocusable";
import {UiInteractable} from "./uiInteractable";
import {UiLayout} from "./uiLayout";
import {UiRect} from "./uiRect";
import {UiState} from "./uiState";
import {UiText} from "./uiText";

const LABEL = "Close";

describe("UiButton", () => {
    test("a button brings its box, label, layout, click and focus, and keeps a label the entity already has", () => {
        const world = new World({platform: new MemoryPlatform()});
        const entityManager = world.entityManager;
        const button = entityManager.createEntity("close", [new UiButton(), Object.assign(new UiText(), {text: LABEL})]);
        const brought = [UiRect, UiState, UiBox, UiText, UiLayout, UiInteractable, UiFocusable];
        expect(brought.filter(ctor => !entityManager.hasComponent(button, ctor)).map(ctor => ctor.name)).toEqual([]);
        expect(entityManager.getComponent<UiText>(button, UiText)?.text).toBe(LABEL);
        expect(entityManager.getComponent<UiInteractable>(button, UiInteractable)?.click).toBe(true);
    });

    test("a new button inherits every style field from the theme", () => {
        const button = new UiButton();
        expect([button.border, button.cornerRadius, button.paddingX, button.paddingY]).toEqual([INHERIT_THEME_BORDER, undefined, undefined, undefined]);
    });
});
