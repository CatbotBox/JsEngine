import {describe, expect, test} from "../../engine/testing/harness";
import {ENGINE_CATALOG, ENGINE_SYSTEM_LISTS} from "./engineCatalog";

describe("engine system lists", () => {
    test("the UI input systems come from engine/ui, brought by any interactive UI component", () => {
        expect(ENGINE_SYSTEM_LISTS).toEqual([
            {
                source: {entryPoint: "engine/ui", name: "UI_INPUT_SYSTEMS"},
                broughtBy: ["UiInteractable", "UiScroll", "UiFocusable", "UiFocusScope", "UiShortcut", "UiTextField", "UiBlocksGameInput"],
            },
        ]);
    });

    test("every name that brings a system list is an engine component the project's code can name", () => {
        const components = new Set(ENGINE_CATALOG.filter(schema => schema.role === "component" && schema.namedByCode).map(schema => schema.name));
        expect(ENGINE_SYSTEM_LISTS.flatMap(list => list.broughtBy).filter(name => !components.has(name))).toEqual([]);
    });
});
