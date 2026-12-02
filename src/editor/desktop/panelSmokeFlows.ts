import {
    CONSOLE_ACTION_HOOK,
    CONSOLE_ENTRY_HOOK,
    CONSOLE_LEVEL_HOOK,
    CONSOLE_REPEAT_HOOK,
    CONSOLE_SEARCH_HOOK,
    DATA_ASSET_DIRTY_HOOK,
    DATA_ASSET_FIELDS_HOOK,
    DATA_ASSET_HOOK,
    DATA_ASSETS_ACTION_HOOK,
    hookSelector,
} from "../project/editorUiHooks";
import type {SmokeFlow} from "./smokeFlows";
import type {SmokeUi} from "./smokeUi";
import {
    ARIA_PRESSED,
    ARIA_SELECTED,
    BACKSPACE_CHORD,
    COMMANDS,
    DISABLED_ATTRIBUTE,
    dockPanel,
    dockTab,
    ENABLED_NUMBER_FIELD,
    FALSE_TEXT,
    NO_MATCH_SEARCH,
    runFromMenu,
    SELECT_ALL_CHORD,
    showDockTab,
    STEP_UP_CHORD,
    toolbarCommand,
    TRUE_TEXT,
} from "./editorSmokeSteps";

const FIELDS_OPEN_TIMEOUT_MS = 5_000;
const SAVE_WHILE_PLAYING_PRESSES = 3;
const SAVE_WHILE_PLAYING_SEARCH = "saved while editing";
const SAVE_CHORD = "Ctrl+S";

export const consoleFlow: SmokeFlow = {
    name: "console",
    async run({ui}) {
        const play = toolbarCommand(COMMANDS.play);
        const warnings = `${dockPanel("console")} ${hookSelector(CONSOLE_ENTRY_HOOK, "warn")}`;
        const repeat = `${warnings} ${hookSelector(CONSOLE_REPEAT_HOOK)}`;
        const collapse = `${dockPanel("console")} ${hookSelector(CONSOLE_ACTION_HOOK, "collapse")}`;
        const search = `${dockPanel("console")} ${hookSelector(CONSOLE_SEARCH_HOOK)}`;
        const warnFilter = `${dockPanel("console")} ${hookSelector(CONSOLE_LEVEL_HOOK, "warn")}`;
        const entries = `${dockPanel("console")} ${hookSelector(CONSOLE_ENTRY_HOOK)}`;
        await showDockTab(ui, "console");
        await ui.click(`${dockPanel("console")} ${hookSelector(CONSOLE_ACTION_HOOK, "clear")}`, "the console's Clear button");
        await ui.waitForCount(entries, 0, "console entries after Clear");
        await ui.click(play, "the Play button");
        await ui.waitForAttribute(play, ARIA_PRESSED, TRUE_TEXT, "the Play button");
        await ui.click(search, "the console search");
        await ui.waitForFocus(search, "the console search");
        await ui.press(SELECT_ALL_CHORD);
        await ui.type(SAVE_WHILE_PLAYING_SEARCH);
        for (let press = 0; press < SAVE_WHILE_PLAYING_PRESSES; press++) await ui.press(SAVE_CHORD);
        await ui.click(play, "the Stop button");
        await ui.waitForAttribute(play, ARIA_PRESSED, FALSE_TEXT, "the Play button");
        await showDockTab(ui, "console");
        await ui.waitForCount(warnings, SAVE_WHILE_PLAYING_PRESSES, "warnings about saving while playing");
        await ui.click(collapse, "the console's Collapse button");
        await ui.waitForAttribute(collapse, ARIA_PRESSED, TRUE_TEXT, "the Collapse button");
        await ui.waitForCount(warnings, 1, "collapsed warnings");
        await ui.waitFor(`the collapsed warning to count ${SAVE_WHILE_PLAYING_PRESSES}`, async () => await ui.text(repeat) === String(SAVE_WHILE_PLAYING_PRESSES));
        await ui.click(warnFilter, "the Warnings filter");
        await ui.waitForAttribute(warnFilter, ARIA_PRESSED, FALSE_TEXT, "the Warnings filter");
        await ui.waitForCount(warnings, 0, "warnings with the Warnings filter off");
        await ui.click(warnFilter, "the Warnings filter");
        await ui.waitForCount(warnings, 1, "warnings with the Warnings filter on");
        await ui.click(collapse, "the console's Collapse button");
        await ui.waitForCount(warnings, SAVE_WHILE_PLAYING_PRESSES, "expanded warnings");
        await ui.click(search, "the console search");
        await ui.press(SELECT_ALL_CHORD);
        await ui.type(NO_MATCH_SEARCH);
        await ui.waitForCount(entries, 0, "console entries matching nonsense");
        await ui.press(SELECT_ALL_CHORD);
        await ui.press(BACKSPACE_CHORD);
        await ui.waitFor("the messages to show again with the search cleared", async () => await ui.visibleCount(entries) >= SAVE_WHILE_PLAYING_PRESSES);
    },
};

async function editableDataAsset(ui: SmokeUi): Promise<string | undefined> {
    const items = `${dockPanel("assets")} ${hookSelector(DATA_ASSET_HOOK)}`;
    const count = await ui.visibleCount(items);
    for (let index = 0; index < count; index++) {
        const paths = await ui.read<string[]>(`[...document.querySelectorAll(${JSON.stringify(items)})].map(item => item.getAttribute(${JSON.stringify(DATA_ASSET_HOOK)}))`);
        const path = paths[index];
        const item = `${dockPanel("assets")} ${hookSelector(DATA_ASSET_HOOK, path)}`;
        await ui.click(item, `the data asset ${path}`);
        await ui.waitForAttribute(item, ARIA_SELECTED, TRUE_TEXT, `the data asset ${path}`);
        const fields = `${dockPanel("assets")} ${hookSelector(DATA_ASSET_FIELDS_HOOK, path)}`;
        const opened = await ui.waitFor(`the fields of ${path}`, () => ui.isVisible(fields), FIELDS_OPEN_TIMEOUT_MS).then(() => true, () => false);
        if (opened && await ui.isVisible(`${fields} ${ENABLED_NUMBER_FIELD}`)) return path;
    }
    return undefined;
}

export const dataAssetsFlow: SmokeFlow = {
    name: "dataAssets",
    async run({ui}) {
        await runFromMenu(ui, "window", COMMANDS.showDataAssets);
        await ui.waitForAttribute(dockTab("assets"), ARIA_SELECTED, TRUE_TEXT, "the data assets tab");
        const items = `${dockPanel("assets")} ${hookSelector(DATA_ASSET_HOOK)}`;
        await ui.waitFor("the project's data assets to be listed", async () => await ui.visibleCount(items) > 0);
        const path = await editableDataAsset(ui);
        ui.expect(path !== undefined, "no listed data asset has a number field to edit");
        const item = `${dockPanel("assets")} ${hookSelector(DATA_ASSET_HOOK, path)}`;
        const field = `${dockPanel("assets")} ${hookSelector(DATA_ASSET_FIELDS_HOOK, path)} ${ENABLED_NUMBER_FIELD}`;
        const save = `${dockPanel("assets")} ${hookSelector(DATA_ASSETS_ACTION_HOOK, "save")}`;
        const revert = `${dockPanel("assets")} ${hookSelector(DATA_ASSETS_ACTION_HOOK, "revert")}`;
        const valueScript = `document.querySelector(${JSON.stringify(field)})?.value ?? null`;
        const before = await ui.read<string | null>(valueScript);
        await ui.click(field, "the first number field");
        await ui.waitForFocus(field, "the first number field");
        await ui.press(STEP_UP_CHORD);
        await ui.waitFor("the data asset to be marked changed", async () => await ui.attribute(item, DATA_ASSET_DIRTY_HOOK) !== null);
        await ui.waitForAttribute(save, DISABLED_ATTRIBUTE, null, "the Save button");
        ui.expect(await ui.read<string | null>(valueScript) !== before, "stepping the number field did not change it");
        await ui.click(revert, "the Revert button");
        await ui.waitFor("the data asset to be unchanged again", async () => await ui.attribute(item, DATA_ASSET_DIRTY_HOOK) === null);
        await ui.waitFor("the field to show the saved value", async () => await ui.read<string | null>(valueScript) === before);
        ui.expect(await ui.attribute(save, DISABLED_ATTRIBUTE) !== null, "Save stays enabled after Revert");
    },
};
