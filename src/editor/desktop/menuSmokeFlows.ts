import {COMMAND_HOOK, COMMAND_PALETTE_SEARCH_HOOK, EDITOR_MENU_IDS, HISTORY_STATE_HOOK, HISTORY_STEP_HOOK, hookSelector} from "../project/editorUiHooks";
import type {SmokeFlow} from "./smokeFlows";
import {
    ARIA_EXPANDED,
    ARIA_SELECTED,
    closeMenus,
    COMMANDS,
    dockPanel,
    dockTab,
    ENTER_CHORD,
    ENTITY_ROWS,
    ESCAPE_CHORD,
    FALSE_TEXT,
    menuButton,
    modal,
    openMenu,
    PALETTE,
    PALETTE_CHORD,
    POPUP,
    popupCommand,
    runFromMenu,
    TRUE_TEXT,
} from "./editorSmokeSteps";

const PALETTE_SEARCH = `${PALETTE} ${hookSelector(COMMAND_PALETTE_SEARCH_HOOK)}`;
const PALETTE_COMMANDS = `${PALETTE} ${hookSelector(COMMAND_HOOK)}`;
const PALETTE_HIGHLIGHTED = `${PALETTE_COMMANDS}[aria-selected="true"]`;
const NO_SUCH_COMMAND_TEXT = "zqxj no such command";
const INSPECTOR_QUERY = "Inspector";
const PALETTE_MIN_COMMANDS = 10;

export const menusFlow: SmokeFlow = {
    name: "menus",
    async run({ui}) {
        for (const menu of EDITOR_MENU_IDS) {
            await openMenu(ui, menu);
            await ui.waitForAttribute(menuButton(menu), ARIA_EXPANDED, TRUE_TEXT, `the ${menu} menu button`);
            ui.expect(await ui.visibleCount(`${POPUP} ${hookSelector(COMMAND_HOOK)}`) > 0, `the ${menu} menu lists no commands`);
            await closeMenus(ui);
            await ui.waitForAttribute(menuButton(menu), ARIA_EXPANDED, FALSE_TEXT, `the ${menu} menu button`);
        }
        await openMenu(ui, "file");
        await ui.hover(menuButton("edit"), "the edit menu");
        await ui.waitForAttribute(menuButton("edit"), ARIA_EXPANDED, TRUE_TEXT, "the edit menu after hovering it with the file menu open");
        await ui.waitForAttribute(menuButton("file"), ARIA_EXPANDED, FALSE_TEXT, "the file menu after hovering away");
        await ui.waitForVisible(popupCommand(COMMANDS.undo), "Undo in the edit menu");
        await ui.click(menuButton("edit"), "the open edit menu");
        await ui.waitForNone(POPUP, "the popup menu after clicking its menu again");
        await runFromMenu(ui, "help", COMMANDS.keyboardShortcuts);
        await ui.waitForVisible(modal("shortcuts"), "the keyboard shortcuts dialog");
        await ui.press(ESCAPE_CHORD);
        await ui.waitForNone(modal("shortcuts"), "the keyboard shortcuts dialog after Escape");
    },
};

export const commandPaletteFlow: SmokeFlow = {
    name: "commandPalette",
    async run({ui}) {
        await ui.press(PALETTE_CHORD);
        await ui.waitForVisible(PALETTE, "the command palette");
        await ui.waitForFocus(PALETTE_SEARCH, "the palette search");
        ui.expect(await ui.visibleCount(PALETTE_COMMANDS) >= PALETTE_MIN_COMMANDS, "the palette lists too few commands");
        await ui.type(NO_SUCH_COMMAND_TEXT);
        await ui.waitForCount(PALETTE_COMMANDS, 0, "palette commands matching nonsense");
        await ui.press(ESCAPE_CHORD);
        await ui.waitForNone(PALETTE, "the command palette after Escape");
        await ui.middleClick(dockTab("inspector"), "the Inspector tab");
        await ui.waitForNone(dockPanel("inspector"), "the inspector after middle-clicking its tab");
        await ui.press(PALETTE_CHORD);
        await ui.waitForFocus(PALETTE_SEARCH, "the palette search");
        await ui.type(INSPECTOR_QUERY);
        await ui.waitForAttribute(PALETTE_HIGHLIGHTED, COMMAND_HOOK, COMMANDS.showInspector, "the highlighted palette command");
        await ui.press(ENTER_CHORD);
        await ui.waitForNone(PALETTE, "the command palette after running a command");
        await ui.waitForVisible(dockPanel("inspector"), "the inspector reopened from the palette");
    },
};

export const undoHistoryFlow: SmokeFlow = {
    name: "undoHistory",
    async run({ui}) {
        await runFromMenu(ui, "edit", COMMANDS.undoHistory);
        await ui.waitForAttribute(dockTab("history"), ARIA_SELECTED, TRUE_TEXT, "the history tab");
        const steps = `${dockPanel("history")} ${hookSelector(HISTORY_STEP_HOOK)}`;
        const current = `${dockPanel("history")} ${hookSelector(HISTORY_STATE_HOOK, "current")}`;
        const undone = `${dockPanel("history")} ${hookSelector(HISTORY_STATE_HOOK, "undone")}`;
        await ui.waitForVisible(current, "the current history step");
        const startDepth = Number(await ui.attribute(current, HISTORY_STEP_HOOK));
        const rowsBefore = await ui.visibleCount(ENTITY_ROWS);
        const createEmpty = `${dockPanel("hierarchy")} ${hookSelector(COMMAND_HOOK, COMMANDS.createEmpty)}`;
        for (const depth of [startDepth + 1, startDepth + 2]) {
            await ui.click(createEmpty, "the hierarchy's Create button");
            await ui.waitForAttribute(current, HISTORY_STEP_HOOK, String(depth), "the current history step");
        }
        await ui.waitForCount(ENTITY_ROWS, rowsBefore + 2, "hierarchy entity rows");
        await ui.waitForCount(undone, 0, "undone history steps");
        await ui.click(`${steps}${hookSelector(HISTORY_STEP_HOOK, startDepth)}`, "the history step before both edits");
        await ui.waitForAttribute(current, HISTORY_STEP_HOOK, String(startDepth), "the current history step");
        await ui.waitForCount(undone, 2, "undone history steps");
        await ui.waitForCount(ENTITY_ROWS, rowsBefore, "hierarchy entity rows after jumping back");
        await ui.click(`${steps}${hookSelector(HISTORY_STEP_HOOK, startDepth + 2)}`, "the last history step");
        await ui.waitForAttribute(current, HISTORY_STEP_HOOK, String(startDepth + 2), "the current history step");
        await ui.waitForCount(ENTITY_ROWS, rowsBefore + 2, "hierarchy entity rows after jumping forward");
        await ui.click(`${steps}${hookSelector(HISTORY_STEP_HOOK, startDepth)}`, "the history step before both edits");
        await ui.waitForCount(ENTITY_ROWS, rowsBefore, "hierarchy entity rows after jumping back again");
    },
};
