import {describe, expect, test} from "../../engine/testing/harness";
import {CommandRegistry} from "./commandRegistry";
import {shortcutRows, shortcutRowsMatching} from "./shortcutRows";

function registryWithShortcuts(): CommandRegistry {
    const registry = new CommandRegistry();
    const run = (): void => undefined;
    registry.add({id: "file.save", category: "File", label: "Save", shortcuts: ["Ctrl+S"], run});
    registry.add({id: "file.close", category: "File", label: "Close Project", run});
    registry.add({id: "edit.redo", category: "Edit", label: "Redo", shortcuts: ["Ctrl+Y", "Ctrl+Shift+Z"], run});
    registry.add({id: "play.play", category: "Play", label: "Play", shortcuts: ["Ctrl+P"], run});
    return registry;
}

describe("shortcut rows (the Keyboard Shortcuts list)", () => {
    test("search matches every word against the category, label and keys, ignoring case", () => {
        const rows = shortcutRows(registryWithShortcuts().all());
        const labels = (query: string) => shortcutRowsMatching(rows, query).map(row => row.label);
        expect(labels("")).toEqual(["Save", "Redo", "Play"]);
        expect(labels("ctrl+shift")).toEqual(["Redo"]);
        expect(labels("  file   SAVE ")).toEqual(["Save"]);
        expect(labels("play ctrl+s")).toEqual([]);
    });
});
