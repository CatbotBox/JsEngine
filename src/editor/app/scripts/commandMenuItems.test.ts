import {describe, expect, test} from "@jsengine/engine/testing";
import type {UiMenuItem} from "@jsengine/engine/ui";
import {commandEntry, commandEntryFor, MENU_SEPARATOR, submenuEntry} from "../../model/commandMenuEntries";
import {CommandRegistry} from "../../model/commandRegistry";
import {CommandUiMenu} from "./commandMenuItems";

const BLOCKED_REASON = "Nothing to act on";
const CHOSEN = "b";

function outline(items: readonly UiMenuItem[]): unknown[] {
    return items.map(item => item.kind === "submenu" ? {[item.label]: outline(item.items ?? [])} : [item.kind, item.label, item.disabled ?? false, item.disabledReason, item.shortcut, item.checked]);
}

describe("CommandUiMenu (command menu entries adapted to engine UiMenuItems, D11)", () => {
    test("labels, shortcuts, disabled reasons, checks, submenus and tidied separators carry over from the command states", () => {
        const registry = new CommandRegistry();
        const ran: string[] = [];
        const open = registry.add({id: "test.open", category: "Test", label: "Open", shortcuts: ["Ctrl+O"], run: () => ran.push("open")});
        const blocked = registry.add({id: "test.blocked", category: "Test", label: "Blocked", disabledReason: () => BLOCKED_REASON, run: () => ran.push("blocked")});
        const pick = registry.addTargeted<string>({id: "test.pick", category: "Test", label: "Pick", labelFor: choice => `Pick ${choice}`, checked: choice => choice === CHOSEN, run: choice => ran.push(choice)});
        const menu = new CommandUiMenu([
            MENU_SEPARATOR,
            commandEntry(open),
            MENU_SEPARATOR,
            MENU_SEPARATOR,
            commandEntry(blocked, "Renamed"),
            submenuEntry("picks", "Picks", [commandEntryFor(pick, "a"), commandEntryFor(pick, CHOSEN)]),
            MENU_SEPARATOR,
        ]);
        expect(outline(menu.items)).toEqual([
            ["item", "Open", false, undefined, "Ctrl+O", undefined],
            ["separator", "", false, undefined, undefined, undefined],
            ["item", "Renamed", true, BLOCKED_REASON, undefined, undefined],
            {Picks: [["checkbox", "Pick a", false, undefined, undefined, false], ["checkbox", "Pick b", false, undefined, undefined, true]]},
        ]);
    });

    test("running a chosen id runs its command with the entry's argument; unknown ids and disabled commands run nothing", () => {
        const registry = new CommandRegistry();
        const ran: string[] = [];
        let allowed = true;
        const pick = registry.addTargeted<string>({id: "test.pick", category: "Test", label: "Pick", disabledReason: () => allowed ? undefined : BLOCKED_REASON, run: choice => ran.push(choice)});
        const menu = new CommandUiMenu([commandEntryFor(pick, "a"), submenuEntry("more", "More", [commandEntryFor(pick, CHOSEN)])]);
        const nested = menu.items[1].items![0];
        expect([menu.run(menu.items[0].id), menu.run(nested.id), menu.run("missing")]).toEqual([true, true, false]);
        allowed = false;
        menu.run(menu.items[0].id);
        expect(ran).toEqual(["a", CHOSEN]);
        expect(new Set([menu.items[0].id, menu.items[1].id, nested.id]).size).toBe(3);
    });
});
