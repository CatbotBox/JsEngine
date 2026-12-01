import {
    CHOICE_HOOK,
    CHOICE_VALUE_HOOK,
    DOCK_PANEL_HOOK,
    DROPDOWN_HOOK,
    FIELD_INPUT_HOOK,
    hookSelector,
    PREFAB_BREADCRUMB_HOOK,
    SCENE_TAB_CLOSE_HOOK,
    SCENE_TAB_HOOK,
} from "../project/editorUiHooks";
import type {SmokeFlow} from "./smokeFlows";
import type {SmokeUi} from "./smokeUi";
import {
    ACTIVE_SCENE_TAB,
    ARIA_PRESSED,
    CHOICE_POPUP,
    closeMenus,
    COMMANDS,
    createFromTemplate,
    DISABLED_ATTRIBUTE,
    ENTITY_ROWS,
    ENTITY_TEMPLATES,
    ESCAPE_CHORD,
    FALSE_TEXT,
    menuCommandEnabled,
    POPUP,
    popupCommand,
    popupSubmenu,
    ROTATED_TEMPLATE,
    runFromMenu,
    SCENE_TABS,
    sceneTab,
    SELECT_ALL_CHORD,
    SPRITE_TEMPLATE,
    TAB_CHORD,
    TITLE_ATTRIBUTE,
    toolbarCommand,
    TRUE_TEXT,
    undoCreation,
} from "./editorSmokeSteps";

const PREFAB_BREADCRUMB = hookSelector(PREFAB_BREADCRUMB_HOOK);
const ARIA_CHECKED = "aria-checked";
const PREFAB_SUFFIX = ".prefab.json";
const MOVE_SNAP_SUBMENU = "snap.move3d";
const EDITED_PATTERN_ROW = "#";
const INSPECTOR_TEXT_LINES_FIELD = `${hookSelector(DOCK_PANEL_HOOK, "inspector")} ${hookSelector(FIELD_INPUT_HOOK, "textLines")}`;

export const pivotCenterFlow: SmokeFlow = {
    name: "pivotCenter",
    async run({ui}) {
        const button = toolbarCommand(COMMANDS.pivotCenter);
        const before = await ui.text(button);
        ui.expect(before !== undefined && before.length > 0, "the Pivot/Center button shows no mode");
        await ui.click(button, "the Pivot/Center button");
        await ui.waitFor("the Pivot/Center button to switch mode", async () => await ui.text(button) !== before);
        await ui.click(button, "the Pivot/Center button");
        await ui.waitFor(`the Pivot/Center button to show ${before} again`, async () => await ui.text(button) === before);
    },
};

async function pickSnapStep(ui: SmokeUi, submenu: string): Promise<void> {
    await ui.click(hookSelector(DROPDOWN_HOOK, "snapSteps"), "the snap steps dropdown");
    await ui.waitForVisible(POPUP, "the snap steps menu");
    await ui.click(popupSubmenu(submenu), `the ${submenu} submenu`);
    await ui.waitForVisible(popupCommand(COMMANDS.snapStep), "snap step choices");
}

export const snapFlow: SmokeFlow = {
    name: "snap",
    async run({ui}) {
        const snap = toolbarCommand(COMMANDS.snap);
        const before = await ui.attribute(snap, ARIA_PRESSED);
        ui.expect(before === TRUE_TEXT || before === FALSE_TEXT, `the Snap button is not a toggle (aria-pressed ${String(before)})`);
        const flipped = before === TRUE_TEXT ? FALSE_TEXT : TRUE_TEXT;
        await ui.click(snap, "the Snap button");
        await ui.waitForAttribute(snap, ARIA_PRESSED, flipped, "the Snap button");
        await ui.click(snap, "the Snap button");
        await ui.waitForAttribute(snap, ARIA_PRESSED, before, "the Snap button");
        const submenu = MOVE_SNAP_SUBMENU;
        const checked = `${popupCommand(COMMANDS.snapStep)}[${ARIA_CHECKED}="${TRUE_TEXT}"]`;
        const unchecked = `${popupCommand(COMMANDS.snapStep)}[${ARIA_CHECKED}="${FALSE_TEXT}"]`;
        await pickSnapStep(ui, submenu);
        const original = await ui.attribute(checked, CHOICE_HOOK);
        const other = await ui.attribute(unchecked, CHOICE_HOOK);
        ui.expect(original !== null && other !== null, "the move step menu marks no current step or offers no other one");
        await ui.click(`${popupCommand(COMMANDS.snapStep)}${hookSelector(CHOICE_HOOK, other!)}`, "another move step");
        await ui.waitForNone(POPUP, "the snap steps menu");
        await pickSnapStep(ui, submenu);
        await ui.waitForAttribute(checked, CHOICE_HOOK, other, "the checked move step");
        await ui.click(`${popupCommand(COMMANDS.snapStep)}${hookSelector(CHOICE_HOOK, original!)}`, "the original move step");
        await ui.waitForNone(POPUP, "the snap steps menu");
        await pickSnapStep(ui, submenu);
        await ui.waitForAttribute(checked, CHOICE_HOOK, original, "the checked move step after restoring it");
        await closeMenus(ui);
    },
};

export const entityTemplatesFlow: SmokeFlow = {
    name: "entityTemplates",
    async run({ui, note}) {
        let created = 0;
        const unavailable: string[] = [];
        for (const template of ENTITY_TEMPLATES) {
            const rowsBefore = await ui.visibleCount(ENTITY_ROWS);
            if (!await menuCommandEnabled(ui, "entity", template.command)) {
                const reason = await ui.attribute(popupCommand(template.command), TITLE_ATTRIBUTE);
                ui.expect(reason !== null && reason.length > 0, `${template.name} is disabled without saying why`);
                unavailable.push(template.name);
                await closeMenus(ui);
                continue;
            }
            await createFromTemplate(ui, template, rowsBefore);
            await undoCreation(ui, rowsBefore);
            created++;
        }
        ui.expect(created > 0, "no entity template can be created in this project");
        if (unavailable.length > 0) note(`not offered by this game: ${unavailable.join(", ")}`);
    },
};

export const spritePatternFlow: SmokeFlow = {
    name: "spritePattern",
    async run({ui, note}) {
        const rowsBefore = await ui.visibleCount(ENTITY_ROWS);
        if (!await menuCommandEnabled(ui, "entity", SPRITE_TEMPLATE.command)) {
            await closeMenus(ui);
            note(`this game offers no ${SPRITE_TEMPLATE.name}, so no inline sprite pattern was edited`);
            return;
        }
        await createFromTemplate(ui, SPRITE_TEMPLATE, rowsBefore);
        const rows = INSPECTOR_TEXT_LINES_FIELD;
        const rowsText = async (): Promise<string | null> => await ui.read<string | null>(`document.querySelector(${JSON.stringify(rows)})?.value ?? null`);
        await ui.waitForVisible(rows, "the new sprite's pattern rows in the inspector");
        const templateRows = await rowsText();
        ui.expect(templateRows !== null && templateRows.length > 0 && templateRows !== EDITED_PATTERN_ROW, `the new sprite's pattern rows are ${JSON.stringify(templateRows)}`);
        await ui.click(rows, "the pattern rows");
        await ui.waitForFocus(rows, "the pattern rows");
        await ui.press(SELECT_ALL_CHORD);
        await ui.type(EDITED_PATTERN_ROW);
        await ui.press(TAB_CHORD);
        await ui.waitFor("the edited pattern rows to stay after leaving the field", async () => await rowsText() === EDITED_PATTERN_ROW);
        await runFromMenu(ui, "edit", COMMANDS.undo);
        await ui.waitFor("Undo to bring back the template's pattern rows", async () => await rowsText() === templateRows);
        await runFromMenu(ui, "edit", COMMANDS.redo);
        await ui.waitFor("Redo to bring back the edited pattern rows", async () => await rowsText() === EDITED_PATTERN_ROW);
        await runFromMenu(ui, "edit", COMMANDS.undo);
        await ui.waitFor("Undo to bring back the template's pattern rows again", async () => await rowsText() === templateRows);
        await runFromMenu(ui, "edit", COMMANDS.undo);
        await ui.waitForCount(ENTITY_ROWS, rowsBefore, "hierarchy entity rows after undoing the sprite");
    },
};

export const localGlobalFlow: SmokeFlow = {
    name: "localGlobal",
    async run({ui, note}) {
        const handles = toolbarCommand(COMMANDS.localGlobal);
        const move = toolbarCommand(COMMANDS.moveTool);
        await ui.click(move, "the Move tool");
        await ui.waitForAttribute(move, ARIA_PRESSED, TRUE_TEXT, "the Move tool");
        const rowsBefore = await ui.visibleCount(ENTITY_ROWS);
        if (!await menuCommandEnabled(ui, "entity", ROTATED_TEMPLATE.command)) {
            await closeMenus(ui);
            ui.expect(await ui.attribute(handles, DISABLED_ATTRIBUTE) !== null, "Local/Global is enabled without a rotated selection");
            note(`this game offers no ${ROTATED_TEMPLATE.name}, so only the disabled Local/Global button was checked`);
            return;
        }
        await createFromTemplate(ui, ROTATED_TEMPLATE, rowsBefore);
        await ui.waitFor("Local/Global to be enabled for the rotated selection", async () => await ui.attribute(handles, DISABLED_ATTRIBUTE) === null);
        const before = await ui.text(handles);
        await ui.click(handles, "the Local/Global button");
        await ui.waitFor("the Local/Global button to switch", async () => await ui.text(handles) !== before);
        await ui.click(handles, "the Local/Global button");
        await ui.waitFor(`the Local/Global button to show ${String(before)} again`, async () => await ui.text(handles) === before);
        await undoCreation(ui, rowsBefore);
    },
};

export const sceneTabsFlow: SmokeFlow = {
    name: "sceneTabs",
    async run({ui, note}) {
        const startTabs = await ui.visibleCount(SCENE_TABS);
        const firstKey = await ui.attribute(ACTIVE_SCENE_TAB, SCENE_TAB_HOOK);
        ui.expect(firstKey !== null, "no scene tab is active");
        const rowsBefore = await ui.visibleCount(ENTITY_ROWS);
        await runFromMenu(ui, "file", COMMANDS.newScene);
        await ui.waitForCount(SCENE_TABS, startTabs + 1, "scene tabs");
        await ui.waitFor("the new scene's tab to be active", async () => await ui.attribute(ACTIVE_SCENE_TAB, SCENE_TAB_HOOK) !== firstKey);
        const newKey = (await ui.attribute(ACTIVE_SCENE_TAB, SCENE_TAB_HOOK))!;
        await ui.waitForCount(ENTITY_ROWS, 0, "entity rows of the new empty scene");
        await ui.click(sceneTab(firstKey!), "the first scene tab");
        await ui.waitForAttribute(ACTIVE_SCENE_TAB, SCENE_TAB_HOOK, firstKey, "the active scene tab");
        await ui.waitForCount(ENTITY_ROWS, rowsBefore, "entity rows of the first scene");
        await runFromMenu(ui, "file", COMMANDS.openScene);
        await ui.waitForVisible(CHOICE_POPUP, "the scene chooser");
        const prefabChoice = `${CHOICE_POPUP} ${hookSelector(CHOICE_VALUE_HOOK)}[${CHOICE_VALUE_HOOK}$="${PREFAB_SUFFIX}"]`;
        await ui.waitFor("the scene chooser to list files", async () => await ui.visibleCount(`${CHOICE_POPUP} ${hookSelector(CHOICE_VALUE_HOOK)}`) > 0);
        if (await ui.visibleCount(prefabChoice) === 0) {
            await ui.press(ESCAPE_CHORD);
            await ui.waitForNone(CHOICE_POPUP, "the scene chooser");
            note("the project has no prefab to open in a tab");
        } else {
            await ui.click(prefabChoice, "a prefab in the scene chooser");
            await ui.waitForCount(SCENE_TABS, startTabs + 2, "scene tabs");
            await ui.waitForVisible(PREFAB_BREADCRUMB, "the prefab breadcrumb");
            const prefabKey = (await ui.attribute(ACTIVE_SCENE_TAB, SCENE_TAB_HOOK))!;
            ui.expect(prefabKey !== firstKey && prefabKey !== newKey, "the prefab did not open in its own tab");
            await ui.click(`${sceneTab(prefabKey)} ${hookSelector(SCENE_TAB_CLOSE_HOOK)}`, "the prefab tab's close button");
            await ui.waitForCount(SCENE_TABS, startTabs + 1, "scene tabs after closing the prefab");
            await ui.waitForNone(PREFAB_BREADCRUMB, "the prefab breadcrumb");
        }
        await ui.click(`${sceneTab(newKey)} ${hookSelector(SCENE_TAB_CLOSE_HOOK)}`, "the new scene tab's close button");
        await ui.waitForCount(SCENE_TABS, startTabs, "scene tabs after closing the new scene");
        await ui.waitForAttribute(ACTIVE_SCENE_TAB, SCENE_TAB_HOOK, firstKey, "the active scene tab");
        await ui.waitForCount(ENTITY_ROWS, rowsBefore, "entity rows of the first scene");
    },
};
