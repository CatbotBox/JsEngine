import {afterEach, beforeEach, describe, expect, MemoryPlatform, test} from "@jsengine/engine/testing";
import {UiText} from "@jsengine/engine/ui";
import {DialogTestWorld} from "./dialogTestWorld";
import {EditorAppShortcutsSystem, NO_MATCHING_SHORTCUTS} from "./shortcuts";
import {SHORTCUTS_TITLE} from "./shortcutsModal";

describe("EditorAppShortcutsSystem (Help > Keyboard Shortcuts in the editor app)", () => {
    let app: DialogTestWorld;

    beforeEach(async () => {
        app = new DialogTestWorld(new MemoryPlatform(), [EditorAppShortcutsSystem]);
        expect(app.project.commands.help.keyboardShortcuts.runAlone()).toBe(true);
        await app.settle();
    });

    afterEach(() => app.dispose());

    function column(name: string): string[] {
        return app.component(app.named(`shortcuts.${name}`), UiText).text.split("\n");
    }

    test("lists every command with keys from the app's registry, a row per command", () => {
        expect(app.shownTexts().includes(SHORTCUTS_TITLE)).toBe(true);
        const labels = column("labels");
        expect(labels.includes("Save")).toBe(true);
        expect(column("keys")[labels.indexOf("Command Palette…")]).toBe("Ctrl+Shift+P");
        expect(column("categories")[labels.indexOf("Redo")]).toBe("Edit");
        expect([column("categories").length, column("keys").length]).toEqual([labels.length, labels.length]);
    });

    test("typing in the search field narrows the list, and says so when nothing matches", async () => {
        await app.frame({type: "text", text: "palette"});
        expect(column("labels")).toEqual(["Command Palette…"]);
        await app.frame({type: "text", text: " zzz"});
        expect([app.component(app.named("shortcuts.labels"), UiText).text, app.shownTexts().includes(NO_MATCHING_SHORTCUTS)]).toEqual(["", true]);
        await app.click(app.named("shortcuts.close"));
        expect(app.modalCount).toBe(0);
    });
});
