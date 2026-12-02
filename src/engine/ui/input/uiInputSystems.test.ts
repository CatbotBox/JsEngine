import {describe, expect, test} from "../../testing/harness";
import {MemoryPlatform} from "../../testing/memoryPlatform";
import {createSystems} from "../../core/createSystems";
import {World} from "../../core/world";
import {UiDrawListSystem} from "../node/uiDrawListSystem";
import {UiFocusSystem} from "./uiFocusSystem";
import {UiInputSystemGroup} from "./uiInputSystemGroup";
import {UI_INPUT_SYSTEMS} from "./uiInputSystems";
import {UiKeyboardSystem} from "./uiKeyboardSystem";
import {UiPointerSystem} from "./uiPointerSystem";
import {UiScrollSystem} from "../node/uiScrollSystem";
import {UiTextFieldHostSystem} from "../textField/uiTextFieldHostSystem";
import {UiTextFieldSystem} from "../textField/uiTextFieldSystem";

function newWorld(): World {
    return new World({platform: new MemoryPlatform()});
}

describe("UI_INPUT_SYSTEMS", () => {
    test("drawing UI creates no UI input systems", () => {
        const world = newWorld();
        world.getOrCreateSystem(UiDrawListSystem);
        world.step();
        expect(UI_INPUT_SYSTEMS.filter(system => world.hasSystem(system))).toEqual([]);
    });

    test("creating them puts pointer, scroll, focus, text field, keyboard and text field host in the UI input group, in that order", () => {
        const world = newWorld();
        createSystems(world, UI_INPUT_SYSTEMS);
        expect(world.tryGetSystem(UiInputSystemGroup)!.systems.map(system => system.constructor)).toEqual([
            UiPointerSystem,
            UiScrollSystem,
            UiFocusSystem,
            UiTextFieldSystem,
            UiKeyboardSystem,
            UiTextFieldHostSystem,
        ]);
    });
});
