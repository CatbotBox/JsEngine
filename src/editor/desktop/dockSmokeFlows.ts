import {CONSOLE_ENTRY_HOOK, CONSOLE_SEARCH_HOOK, DOCK_PANEL_HOOK, DOCK_TAB_CLOSE_HOOK, hookSelector} from "../project/editorUiHooks";
import type {DockPanelId} from "../project/dockPanelIds";
import {DOCK_LAYOUT_STORAGE_KEY} from "../project/dockWindows";
import type {DockBounds} from "../../engine/ui/dock/dockLayout";
import type {SmokeFlow, SmokeHost} from "./smokeFlows";
import type {SmokeUi} from "./smokeUi";
import {
    ARIA_SELECTED,
    BACKSPACE_CHORD,
    COMMANDS,
    dockPanel,
    dockTab,
    ESCAPE_CHORD,
    NO_MATCH_SEARCH,
    PALETTE,
    PALETTE_CHORD,
    popupCommand,
    PROJECT_BUDGET_MS,
    PROJECT_OPEN_TIMEOUT_MS,
    READY_STATE,
    runFromMenu,
    SELECT_ALL_CHORD,
    showDockTab,
    TRUE_TEXT,
    waitForPageState,
} from "./editorSmokeSteps";
import {boundsText, floatFromTabMenu, FLOATING_DOCK, inSameStack, noFloatingWindows, onlyFloatingWindow} from "./viewportSmokeSteps";

const DEFAULT_SHOWN_PANELS: readonly DockPanelId[] = ["hierarchy", "scene", "game", "inspector", "project"];
const MOVED_FLOATING_BOUNDS: DockBounds = {x: 40, y: 40, width: 460, height: 340};
const CONSOLE_WARNINGS = `${hookSelector(DOCK_PANEL_HOOK, "console")} ${hookSelector(CONSOLE_ENTRY_HOOK, "warn")}`;
const POPUP_BLOCKED_TEXT = "could not open";
const BLOCKED_OPEN_PROPERTY = "__smokeUnblockedOpen";
const BLOCK_POPUPS_SCRIPT = `(() => {
    window.${BLOCKED_OPEN_PROPERTY} = window.open;
    window.open = () => null;
    return true;
})()`;
const UNBLOCK_POPUPS_SCRIPT = `(() => {
    if (window.${BLOCKED_OPEN_PROPERTY} !== undefined) window.open = window.${BLOCKED_OPEN_PROPERTY};
    delete window.${BLOCKED_OPEN_PROPERTY};
    return true;
})()`;
const SAVED_FLOATING_BOUNDS_SCRIPT = `(() => {
    try {
        return JSON.parse(localStorage.getItem(${JSON.stringify(DOCK_LAYOUT_STORAGE_KEY)}) ?? "null")?.floating?.[0]?.bounds ?? null;
    } catch {
        return null;
    }
})()`;

export const dockingFlow: SmokeFlow = {
    name: "docking",
    async run({ui}) {
        await ui.waitForVisible(dockPanel("inspector"), "the inspector");
        await ui.click(`${dockTab("inspector")} ${hookSelector(DOCK_TAB_CLOSE_HOOK)}`, "the Inspector tab's close button");
        await ui.waitForNone(dockTab("inspector"), "the Inspector tab after closing it");
        await ui.waitForNone(dockPanel("inspector"), "the inspector after closing its tab");
        await runFromMenu(ui, "window", COMMANDS.showInspector);
        await ui.waitForAttribute(dockTab("inspector"), ARIA_SELECTED, TRUE_TEXT, "the reopened Inspector tab");
        await ui.waitForVisible(dockPanel("inspector"), "the inspector after Window > Inspector");
        ui.expect(!await inSameStack(ui, "console", "hierarchy"), "the Console tab already shares the Hierarchy's stack");
        await ui.drag(dockTab("console"), dockTab("hierarchy"), "dragging the Console tab onto the Hierarchy tab");
        await ui.waitFor("the Console tab to join the Hierarchy's stack", () => inSameStack(ui, "console", "hierarchy"));
        await ui.waitForAttribute(dockTab("console"), ARIA_SELECTED, TRUE_TEXT, "the moved Console tab");
        await ui.waitForVisible(dockPanel("console"), "the console in the Hierarchy's stack");
        await ui.waitForNone(dockPanel("hierarchy"), "the hierarchy behind the Console tab");
        await runFromMenu(ui, "window", COMMANDS.resetLayout);
        await ui.waitFor("Reset Layout to put the Console tab back beside the Project tab", () => inSameStack(ui, "console", "project"));
        ui.expect(!await inSameStack(ui, "console", "hierarchy"), "the Console tab stayed in the Hierarchy's stack after Reset Layout");
        for (const panel of DEFAULT_SHOWN_PANELS) await ui.waitForVisible(dockPanel(panel), `the ${panel} panel after Reset Layout`);
    },
};

function sameBounds(a: DockBounds | null, b: DockBounds): boolean {
    return a !== null && a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;
}

async function withPopupsBlocked(ui: SmokeUi, blocked: () => Promise<void>): Promise<void> {
    await ui.read<boolean>(BLOCK_POPUPS_SCRIPT);
    try {
        await blocked();
    } finally {
        await ui.read<boolean>(UNBLOCK_POPUPS_SCRIPT);
    }
}

async function floatingWindowFlowSteps(ui: SmokeUi, host: SmokeHost, note: (text: string) => void): Promise<void> {
    ui.expect(host.floatingWindows().length === 0, "a floating window was already open");
    const floatingConsole = `${FLOATING_DOCK} ${dockPanel("console")}`;
    const search = `${dockPanel("console")} ${hookSelector(CONSOLE_SEARCH_HOOK)}`;
    const entries = `${dockPanel("console")} ${hookSelector(CONSOLE_ENTRY_HOOK)}`;
    await showDockTab(ui, "console");
    await floatFromTabMenu(ui, "console");
    const floating = await onlyFloatingWindow(ui, host, "the Console's window");
    const floatingUi = ui.onPage(floating);
    await floatingUi.waitForVisible(floatingConsole, "the console in its floating window");
    await ui.waitForNone(dockTab("console"), "the Console tab in the main window");
    ui.expect(await ui.read<boolean>("crossOriginIsolated"), "the main window lost cross-origin isolation once a floating window opened");
    await floatingUi.click(search, "the floating console's search");
    await floatingUi.waitForFocus(search, "the floating console's search");
    await floatingUi.type(NO_MATCH_SEARCH);
    await floatingUi.waitForCount(entries, 0, "floating console entries matching nonsense");
    await floatingUi.press(SELECT_ALL_CHORD);
    await floatingUi.press(BACKSPACE_CHORD);
    await floatingUi.press(PALETTE_CHORD);
    await floatingUi.waitForVisible(PALETTE, "the command palette opened from the floating window");
    await floatingUi.press(ESCAPE_CHORD);
    await floatingUi.waitForNone(PALETTE, "the floating window's command palette after Escape");
    floating.setBounds(MOVED_FLOATING_BOUNDS);
    const moved = floating.bounds();
    let saved: DockBounds | null = null;
    await ui.waitFor(`the layout to save the moved window at ${boundsText(moved)}`, async () => sameBounds(saved = await ui.read<DockBounds | null>(SAVED_FLOATING_BOUNDS_SCRIPT), moved))
        .catch(error => ui.fail(`${error instanceof Error ? error.message : String(error)}; saved ${boundsText(saved)}`));
    await host.reloadPage();
    await waitForPageState(ui, READY_STATE, PROJECT_OPEN_TIMEOUT_MS);
    const restored = await onlyFloatingWindow(ui, host, "the Console's window reopened after a reload", floating);
    ui.expect(sameBounds(restored.bounds(), moved), `the reopened window is at ${boundsText(restored.bounds())}, not ${boundsText(moved)}`);
    note(`window ${floating.id} moved to ${boundsText(moved)}; window ${restored.id} reopened at ${boundsText(restored.bounds())} after a reload`);
    const restoredUi = ui.onPage(restored);
    await restoredUi.waitForVisible(floatingConsole, "the console in the reopened floating window");
    await restoredUi.rightClick(dockTab("console"), "the floating Console tab");
    await restoredUi.click(popupCommand(COMMANDS.dockTab), "Dock Tab in the floating Console tab's menu");
    await noFloatingWindows(ui, host, "the floating window to close once its last tab docked");
    await ui.waitFor("the docked Console tab to join the Project tab", () => inSameStack(ui, "console", "project"));
    await ui.dragOutside(dockTab("console"), "dragging the Console tab out of the main window");
    const dragged = await onlyFloatingWindow(ui, host, "the window the dragged Console tab opened");
    await ui.onPage(dragged).waitForVisible(floatingConsole, "the dragged console in its floating window");
    dragged.close();
    await noFloatingWindows(ui, host, "the floating window to close from its frame");
    await ui.waitForNone(dockTab("console"), "the Console tab once its window closed");
    await runFromMenu(ui, "window", COMMANDS.showConsole);
    await ui.waitFor("Window > Console to reopen the Console beside the Project tab", () => inSameStack(ui, "console", "project"));
    await floatFromTabMenu(ui, "console");
    await onlyFloatingWindow(ui, host, "the Console's window, floated again");
    await runFromMenu(ui, "window", COMMANDS.resetLayout);
    await noFloatingWindows(ui, host, "Reset Layout to close the floating window");
    await ui.waitFor("Reset Layout to put the Console tab back beside the Project tab", () => inSameStack(ui, "console", "project"));
    await withPopupsBlocked(ui, async () => {
        await floatFromTabMenu(ui, "console");
        await ui.waitFor("a warning that the blocked window sent the Console back", async () => (await ui.texts(CONSOLE_WARNINGS)).some(text => text.includes(POPUP_BLOCKED_TEXT)));
    });
    ui.expect(host.floatingWindows().length === 0, "a floating window opened while pop-ups were blocked");
    await ui.waitFor("the blocked Console to stay beside the Project tab", () => inSameStack(ui, "console", "project"));
}

export const floatingWindowFlow: SmokeFlow = {
    name: "floatingWindow",
    budgetMs: PROJECT_BUDGET_MS,
    async run({ui, host, note}) {
        try {
            await floatingWindowFlowSteps(ui, host, note);
        } finally {
            if (host.floatingWindows().length > 0) await runFromMenu(ui, "window", COMMANDS.resetLayout).catch(() => undefined);
        }
    },
};
