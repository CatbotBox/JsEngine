import {describe, expect, test} from "../../engine/testing/harness";
import {ENGINE_CATALOG, ENGINE_SYSTEM_LISTS} from "./engineCatalog";

describe("engine system lists", () => {
    test("the UI input systems come from engine/ui, brought by any interactive UI component, the button system by UiButton or UiToggle, and the toggle systems by UiToggle alone", () => {
        expect(ENGINE_SYSTEM_LISTS).toEqual([
            {
                source: {entryPoint: "engine/ui", name: "UI_INPUT_SYSTEMS"},
                broughtBy: ["UiInteractable", "UiButton", "UiToggle", "UiScroll", "UiFocusable", "UiFocusScope", "UiShortcut", "UiTextField", "UiBlocksGameInput"],
            },
            {
                source: {entryPoint: "engine/ui", name: "UI_BUTTON_SYSTEMS"},
                broughtBy: ["UiButton", "UiToggle"],
            },
            {
                source: {entryPoint: "engine/ui", name: "UI_TOGGLE_SYSTEMS"},
                broughtBy: ["UiToggle"],
            },
        ]);
    });

    test("every name that brings a system list is an engine component the project's code can name", () => {
        const components = new Set(ENGINE_CATALOG.filter(schema => schema.role === "component" && schema.namedByCode).map(schema => schema.name));
        expect(ENGINE_SYSTEM_LISTS.flatMap(list => list.broughtBy).filter(name => !components.has(name))).toEqual([]);
    });
});
