import {describe, expect, test} from "../../engine/testing/harness";
import {fakeEditor} from "./editorCommandsTestHarness";
import {shortcutRows} from "../model/shortcutRows";

describe("editor shortcuts", () => {
    test("the shortcut list groups commands by category and lists every key of a command", () => {
        const rows = shortcutRows(fakeEditor().registry.all());
        expect(rows.find(row => row.label === "Redo")?.shortcuts).toEqual(["Ctrl+Y", "Ctrl+Shift+Z"]);
        expect([...new Set(rows.map(row => row.category))]).toEqual(["File", "Edit", "Play", "Tools", "Help"]);
        expect(rows.every(row => row.shortcuts.length > 0)).toBe(true);
        expect(rows.find(row => row.label === "Open Scene…")?.shortcuts).toEqual(["Ctrl+O"]);
    });
});
