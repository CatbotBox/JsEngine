import {describe, expect, test} from "../../testing/harness";
import {MemoryPlatform} from "../../testing/memoryPlatform";
import {World} from "../../core";
import {UiNumberField} from "./uiNumberField";
import {DEFAULT_NUMBER_MAX} from "./uiNumberValue";
import {UiRect} from "../node/uiRect";
import {UiState} from "../node/uiState";
import {UiTextField} from "../textField/uiTextField";
import {UiTextFieldState} from "../textField/uiTextFieldState";

const PLACEHOLDER = "lives";

describe("UiNumberField", () => {
    test("a number field brings a text field with its editing state, and keeps a text field the entity already has", () => {
        const world = new World({platform: new MemoryPlatform()});
        const entityManager = world.entityManager;
        const field = entityManager.createEntity("lives", [new UiNumberField(), Object.assign(new UiTextField(), {placeholder: PLACEHOLDER})]);
        const brought = [UiTextField, UiTextFieldState, UiRect, UiState];
        expect(brought.filter(ctor => !entityManager.hasComponent(field, ctor)).map(ctor => ctor.name)).toEqual([]);
        expect(entityManager.getComponent<UiTextField>(field, UiTextField)?.placeholder).toBe(PLACEHOLDER);
    });

    test("a new number field runs over 0..100 in whole steps and rounds to them", () => {
        const field = new UiNumberField();
        expect([field.value, field.min, field.max, field.step, field.decimals, field.exact]).toEqual([0, 0, DEFAULT_NUMBER_MAX, 1, 0, false]);
    });
});
