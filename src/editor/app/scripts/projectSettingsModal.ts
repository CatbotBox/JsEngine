import {commandBufferOf} from "@jsengine/engine/core";
import type {Entity, World} from "@jsengine/engine/core";
import {UiModal, UiScroll, UiShortcut, UiSize, UiTabs, UiTooltip} from "@jsengine/engine/ui";
import type {UiEvents} from "@jsengine/engine/ui";
import {CLOSE_TEXT} from "../../model/preferencesTexts";
import {projectSettingsStatusText} from "../../model/projectSettingsChoices";
import type {ProjectSettingsModel} from "../../model/projectSettingsModel";
import {projectSettingsTabTitles} from "../../model/projectSettingsTabTitles";
import {CHANGED_ON_DISK_TEXT, PROJECT_SETTINGS_TAB_LABELS, PROJECT_SETTINGS_TABS, PROJECT_SETTINGS_TITLE} from "../../model/projectSettingsTexts";
import type {ProjectSettingsTabName} from "../../model/projectSettingsTexts";
import {buttonParts, columnLayout, DIALOG_BUTTON_GAP, DialogTree, fillWidth, fixedSize, NO_TEXT, primaryButtonParts, rowLayout, showDisabled, showEnabled, showText, textOf, wrappedTextParts} from "./dialogTree";
import type {ShownDialog} from "./dialogSystem";

export interface ProjectSettingsModal extends ShownDialog {
    readonly tabs: Entity;
    readonly pages: Readonly<Record<ProjectSettingsTabName, Entity>>;
    readonly notice: Entity;
    readonly status: Entity;
    readonly revert: Entity;
    readonly save: Entity;
    readonly close: Entity;
}

export const REVERT_TEXT = "Revert";
export const SAVE_TEXT = "Save";
const SAVE_CHORD = "Ctrl+S";
const SAVE_HINT = `Write the changed settings (${SAVE_CHORD})`;
const SAVE_SHORTCUT = "projectSettings.save";
export const PROJECT_SETTINGS_WIDTH = 84;

const DIALOG_NAME = "projectSettings";
const TABS_HEIGHT = 30;
const PAGE_GAP = 0;
const FILLS = 1;
const STAYS_OPEN_ON_ESCAPE = false;

function pageSize(): UiSize {
    return Object.assign(new UiSize(), {widthMode: "fill", width: FILLS, heightMode: "fill", height: FILLS});
}

export function spawnProjectSettingsModal(world: World): ProjectSettingsModal {
    const tree = new DialogTree(world, DIALOG_NAME, PROJECT_SETTINGS_TITLE, Object.assign(new UiModal(), {dismissOnEscape: STAYS_OPEN_ON_ESCAPE}));
    const titles = PROJECT_SETTINGS_TABS.map(tab => PROJECT_SETTINGS_TAB_LABELS[tab]);
    const width = tree.look.settingsFormOrNone?.contentWidth ?? PROJECT_SETTINGS_WIDTH;
    const tabs = tree.add(tree.dialog, "tabs", [Object.assign(new UiTabs(), {titles}), fixedSize(width, TABS_HEIGHT)]);
    const pages = Object.fromEntries(PROJECT_SETTINGS_TABS.map(tab => [tab, tree.add(tabs, tab, [new UiScroll(), columnLayout(PAGE_GAP), pageSize()])])) as Record<ProjectSettingsTabName, Entity>;
    const notice = tree.add(tree.dialog, "notice", wrappedTextParts(NO_TEXT, width, tree.look.warning));
    const footer = tree.add(tree.dialog, "footer", [rowLayout(DIALOG_BUTTON_GAP, "spaceBetween"), fillWidth()]);
    const status = tree.add(footer, "status", [textOf(NO_TEXT, tree.look.note)]);
    const buttons = tree.add(footer, "buttons", [rowLayout(DIALOG_BUTTON_GAP)]);
    const revert = tree.add(buttons, "revert", buttonParts(REVERT_TEXT));
    const save = tree.add(buttons, "save", [...primaryButtonParts(SAVE_TEXT, tree.look), Object.assign(new UiTooltip(), {text: SAVE_HINT})]);
    const close = tree.add(buttons, "close", buttonParts(CLOSE_TEXT));
    tree.finish();
    commandBufferOf(world).addComponent(tree.modal, Object.assign(new UiShortcut(), {chord: SAVE_CHORD, name: SAVE_SHORTCUT}));
    return {modal: tree.modal, firstFocus: close, tabs, pages, notice, status, revert, save, close};
}

export function asksToSave(shown: ProjectSettingsModal, events: UiEvents): boolean {
    return events.clicked(shown.save) || events.of("shortcut").some(({target, name}) => target === shown.modal && name === SAVE_SHORTCUT);
}

export function showProjectSettingsTabTitles(world: World, shown: ProjectSettingsModal, model: ProjectSettingsModel): void {
    const tabs = world.entityManager.getComponent<UiTabs>(shown.tabs, UiTabs), titles = projectSettingsTabTitles(model);
    if (tabs !== undefined && tabs.titles.some((title, index) => title !== titles[index])) tabs.titles = titles;
}

export function showProjectSettingsFooter(world: World, shown: ProjectSettingsModal, model: ProjectSettingsModel): void {
    const changedOnDisk = model.changedOnDisk.size > 0;
    showText(world, shown.status, projectSettingsStatusText(model));
    showDisabled(world, shown.save, !model.savable);
    showDisabled(world, shown.revert, !model.dirty && !changedOnDisk);
    showText(world, shown.notice, changedOnDisk ? CHANGED_ON_DISK_TEXT : NO_TEXT);
    showEnabled(world, shown.notice, changedOnDisk);
}
