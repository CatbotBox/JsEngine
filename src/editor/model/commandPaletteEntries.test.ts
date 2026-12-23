import {describe, expect, test} from "../../engine/testing/harness";
import {enabledPaletteEntriesFirst, paletteEntries} from "./commandPaletteEntries";
import {CommandRegistry} from "./commandRegistry";

describe("command palette entries", () => {
    test("commands that can run alone, planned commands and each choice become entries; context-only commands do not", () => {
        const registry = new CommandRegistry();
        let ran = "";
        registry.add({id: "save", category: "File", label: "Save", shortcuts: ["Ctrl+S"], run: () => ran = "save"});
        registry.addPlanned({id: "saveAs", category: "File", label: "Save As…", reason: "later"});
        registry.addTargeted<string>({id: "rename", category: "Assets", label: "Rename", run: () => undefined});
        registry.addTargeted<string>({id: "aspect", category: "Game View", label: "Aspect", labelFor: id => `Aspect ${id}`, choices: () => ["16:9", "4:3"], run: id => ran = id});
        const entries = paletteEntries(registry.all());
        expect(entries.map(item => [item.category, item.label, item.shortcutText, item.enabled, item.reason])).toEqual([
            ["File", "Save", "Ctrl+S", true, undefined],
            ["File", "Save As…", undefined, false, "later"],
            ["Game View", "Aspect 16:9", undefined, true, undefined],
            ["Game View", "Aspect 4:3", undefined, true, undefined],
        ]);
        expect(new Set(entries.map(item => item.key)).size).toBe(entries.length);
        expect(enabledPaletteEntriesFirst(entries).map(item => item.label)).toEqual(["Save", "Aspect 16:9", "Aspect 4:3", "Save As…"]);
        entries[3].run();
        expect(ran).toBe("4:3");
        expect(entries[1].run()).toBe(false);
    });
});
