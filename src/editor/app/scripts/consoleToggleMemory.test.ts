import {describe, expect, MemoryPlatform, test} from "@jsengine/engine/testing";
import {UiToggle} from "@jsengine/engine/ui";
import {CONSOLE_TOGGLES_STORAGE_KEY, consoleTogglesText, parseConsoleToggles} from "../../model/consoleToggles";
import {AppUiTestWorld} from "./appUiTestWorld";
import {EditorAppConsolePanel} from "./consolePanelState";
import {ConsoleTestWorld} from "./consoleTestHarness";
import {editorAppStorageOf} from "./editorAppStorage";

describe("the Console's level toggles and Collapse across runs", () => {
    test("stored toggles are restored at start, and toggling stores them again", async () => {
        const consoleWorld = new ConsoleTestWorld(new MemoryPlatform());
        const storage = editorAppStorageOf(consoleWorld.world);
        storage.write(CONSOLE_TOGGLES_STORAGE_KEY, consoleTogglesText({hiddenLevels: ["debug"], collapsed: true}));
        const app = new AppUiTestWorld(consoleWorld.world);
        await app.settle();
        const view = consoleWorld.world.resources.get(EditorAppConsolePanel).view;
        expect([view.shows("debug"), view.shows("warn"), view.collapsed]).toEqual([false, true, true]);
        expect(app.component(consoleWorld.entity("consoleCollapse"), UiToggle).on).toBe(true);
        await app.click(consoleWorld.entity("consoleLevelWarnings"));
        expect(parseConsoleToggles(storage.read(CONSOLE_TOGGLES_STORAGE_KEY))).toEqual({hiddenLevels: ["warn", "debug"], collapsed: true});
    });
});
