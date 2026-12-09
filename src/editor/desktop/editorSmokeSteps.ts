import {
    CHOICE_POPUP_HOOK,
    COMMAND_HOOK,
    COMMAND_PALETTE_HOOK,
    DOCK_PANEL_HOOK,
    DOCK_TAB_HOOK,
    EDITOR_TITLE_HOOK,
    EDITOR_VIEWPORT_HOOK,
    FIELD_INPUT_HOOK,
    HIERARCHY_ENTITY_HOOK,
    hookSelector,
    MENU_HOOK,
    MODAL_HOOK,
    MODAL_INPUT_HOOK,
    POPUP_MENU_HOOK,
    PROJECT_ITEM_HOOK,
    SCENE_TAB_HOOK,
    SUBMENU_HOOK,
    TOOLBAR_HOOK,
} from "../project/editorUiHooks";
import type {EditorMenuId, ModalKind} from "../project/editorUiHooks";
import type {DockPanelId} from "../project/dockPanelIds";
import {SmokeFailure} from "./smokeUi";
import type {SmokeUi} from "./smokeUi";

export interface TemplateCommand {
    readonly command: string;
    readonly name: string;
}

export const POPUP = hookSelector(POPUP_MENU_HOOK);
export const PALETTE = hookSelector(COMMAND_PALETTE_HOOK);
const TOOLBAR = hookSelector(TOOLBAR_HOOK);
export const ENTITY_ROWS = `${hookSelector(DOCK_PANEL_HOOK, "hierarchy")} ${hookSelector(HIERARCHY_ENTITY_HOOK)}`;
export const SELECTED_ENTITY_ROWS = `${ENTITY_ROWS}[aria-selected="true"]`;
export const SCENE_TABS = hookSelector(SCENE_TAB_HOOK);
export const ACTIVE_SCENE_TAB = `${SCENE_TABS}[aria-selected="true"]`;
export const CHOICE_POPUP = hookSelector(CHOICE_POPUP_HOOK);
export const EDITOR_TITLE = hookSelector(EDITOR_TITLE_HOOK);
const PAGE_STATE_SCRIPT = "document.documentElement.dataset.editorState ?? null";
export const READY_STATE = "ready";
export const ARIA_EXPANDED = "aria-expanded";
export const ARIA_SELECTED = "aria-selected";
export const ARIA_PRESSED = "aria-pressed";
export const TRUE_TEXT = "true";
export const FALSE_TEXT = "false";
export const NO_MATCH_SEARCH = "zqxj no such message";
export const PROJECT_BUDGET_MS = 180_000;
export const PROJECT_OPEN_TIMEOUT_MS = 120_000;
const UNDO_CHORD = "Ctrl+Z";
export const PALETTE_CHORD = "Ctrl+Shift+P";
export const SELECT_ALL_CHORD = "Ctrl+A";
export const STEP_UP_CHORD = "ArrowUp";
export const ESCAPE_CHORD = "Escape";
export const ENTER_CHORD = "Enter";
export const BACKSPACE_CHORD = "Backspace";
export const TAB_CHORD = "Tab";
export const DISABLED_ATTRIBUTE = "disabled";
export const TITLE_ATTRIBUTE = "title";
export const COMMANDS = {
    undo: "edit.undo",
    redo: "edit.redo",
    undoHistory: "edit.undoHistory",
    keyboardShortcuts: "help.keyboardShortcuts",
    showInspector: "window.inspector",
    resetLayout: "window.resetLayout",
    floatTab: "window.floatTab",
    dockTab: "window.dockTab",
    showConsole: "window.console",
    showDataAssets: "window.assets",
    showNetwork: "window.network",
    showEntitySystems: "window.entitySystems",
    pivotCenter: "tools.togglePivotCenter",
    localGlobal: "tools.toggleLocalGlobal",
    moveTool: "tools.move",
    rotateTool: "tools.rotate",
    frameSelected: "edit.frameSelected",
    handTool: "tools.hand",
    addTab: "window.addTab",
    snap: "tools.toggleSnap",
    snapStep: "tools.snapStep",
    play: "play.play",
    pause: "play.pause",
    newScene: "file.newScene",
    openScene: "file.openScene",
    save: "file.save",
    build: "file.build",
    closeProject: "file.closeProject",
    createEmpty: "entity.createEmpty",
    createDataAsset: "assets.createDataAsset",
    createConfigAsset: "assets.createConfigAsset",
    createScript: "assets.createScript",
    openAsset: "assets.open",
    projectSettings: "file.projectSettings",
    importAseprite: "assets.importAseprite",
    previewTweens: "tween.preview",
} as const;
export const ENTITY_TEMPLATES: readonly TemplateCommand[] = [
    {command: "entity.createCamera", name: "Camera"},
    {command: "entity.createSprite", name: "Sprite"},
    {command: "entity.createText", name: "Text"},
    {command: "entity.createMesh", name: "Mesh"},
    {command: "entity.createDirectionalLight", name: "Directional Light"},
    {command: "entity.createPointLight", name: "Point Light"},
    {command: "entity.createAmbientLight", name: "Ambient Light"},
];
export const ROTATED_TEMPLATE: TemplateCommand = {command: "entity.createDirectionalLight", name: "Directional Light"};
export const SPRITE_TEMPLATE: TemplateCommand = {command: "entity.createSprite", name: "Sprite"};
export const ENABLED_NUMBER_FIELD = `${hookSelector(FIELD_INPUT_HOOK, "number")}:not(:disabled)`;
export const GAME_VIEWPORT = hookSelector(EDITOR_VIEWPORT_HOOK, "game");
export const PAGE_CLOCK_SCRIPT = "performance.now()";
const STATUS_SELECTOR = "output.toolbar-status";
export const STATUS_TEXT_SCRIPT = `document.querySelector(${JSON.stringify(STATUS_SELECTOR)})?.textContent ?? ""`;
const STATUS_PROBE_PROPERTY = "__smokeStatusTexts";
const RECORD_STATUS_SCRIPT = `(() => {
    const status = document.querySelector(${JSON.stringify(STATUS_SELECTOR)});
    const text = Object.getOwnPropertyDescriptor(Node.prototype, "textContent");
    window.${STATUS_PROBE_PROPERTY} = [];
    Object.defineProperty(status, "textContent", {
        configurable: true,
        get() { return text.get.call(this); },
        set(value) { window.${STATUS_PROBE_PROPERTY}.push(String(value)); text.set.call(this, value); },
    });
    return true;
})()`;
const RECORDED_STATUS_SCRIPT = `(window.${STATUS_PROBE_PROPERTY} ?? [])`;

export async function recordStatusTexts(ui: SmokeUi): Promise<void> {
    await ui.read<boolean>(RECORD_STATUS_SCRIPT);
}

export async function recordedStatusTexts(ui: SmokeUi): Promise<string[]> {
    return await ui.read<string[]>(RECORDED_STATUS_SCRIPT);
}

export function pauseScript(ms: number): string {
    return `new Promise(resolve => setTimeout(() => resolve(true), ${ms}))`;
}

export function menuButton(menu: EditorMenuId): string {
    return hookSelector(MENU_HOOK, menu);
}

export function popupCommand(command: string): string {
    return `${POPUP} ${hookSelector(COMMAND_HOOK, command)}`;
}

export function popupSubmenu(id: string): string {
    return `${POPUP} ${hookSelector(SUBMENU_HOOK, id)}`;
}

export function toolbarCommand(command: string): string {
    return `${TOOLBAR} ${hookSelector(COMMAND_HOOK, command)}`;
}

export function dockPanel(panel: DockPanelId): string {
    return hookSelector(DOCK_PANEL_HOOK, panel);
}

export function dockTab(panel: DockPanelId): string {
    return hookSelector(DOCK_TAB_HOOK, panel);
}

export function modal(kind: ModalKind): string {
    return hookSelector(MODAL_HOOK, kind);
}

export async function answerTextPrompt(ui: SmokeUi, text: string): Promise<void> {
    const input = `${modal("text")} ${hookSelector(MODAL_INPUT_HOOK)}`;
    await ui.waitForVisible(modal("text"), "the name prompt");
    await ui.waitForFocus(input, "the name prompt's field");
    await ui.press(SELECT_ALL_CHORD);
    await ui.type(text);
    await ui.press(ENTER_CHORD);
    await ui.waitForNone(modal("text"), "the name prompt");
}

export function sceneTab(key: string): string {
    return hookSelector(SCENE_TAB_HOOK, key);
}

export function projectItem(path: string): string {
    return `${dockPanel("project")} ${hookSelector(PROJECT_ITEM_HOOK, path)}`;
}

async function pageState(ui: SmokeUi): Promise<string | null> {
    return await ui.read<string | null>(PAGE_STATE_SCRIPT);
}

export async function waitForPageState(ui: SmokeUi, state: string, timeoutMs?: number): Promise<void> {
    let seen: string | null = null;
    await ui.waitFor(`the editor page to be ${state}`, async () => (seen = await pageState(ui)) === state, timeoutMs).catch(error => {
        throw new SmokeFailure(`${error instanceof Error ? error.message : String(error)}; it was ${String(seen)}`);
    });
}

export async function openMenu(ui: SmokeUi, menu: EditorMenuId): Promise<void> {
    await ui.click(menuButton(menu), `the ${menu} menu`);
    await ui.waitForVisible(POPUP, `the ${menu} menu popup`);
}

export async function closeMenus(ui: SmokeUi): Promise<void> {
    await ui.press(ESCAPE_CHORD);
    await ui.waitForNone(POPUP, "the popup menu");
}

export async function runFromMenu(ui: SmokeUi, menu: EditorMenuId, command: string, submenus: readonly string[] = []): Promise<void> {
    await openMenu(ui, menu);
    for (const submenu of submenus) await ui.click(popupSubmenu(submenu), `the ${submenu} submenu`);
    await ui.click(popupCommand(command), command);
    await ui.waitForNone(POPUP, "the popup menu");
}

export async function menuCommandEnabled(ui: SmokeUi, menu: EditorMenuId, command: string): Promise<boolean> {
    await openMenu(ui, menu);
    await ui.waitForVisible(popupCommand(command), command);
    return await ui.attribute(popupCommand(command), DISABLED_ATTRIBUTE) === null;
}

export async function showDockTab(ui: SmokeUi, panel: DockPanelId): Promise<void> {
    await ui.click(dockTab(panel), `the ${panel} tab`);
    await ui.waitForAttribute(dockTab(panel), ARIA_SELECTED, TRUE_TEXT, `the ${panel} tab`);
    await ui.waitForVisible(dockPanel(panel), `the ${panel} panel`);
}

export async function createFromTemplate(ui: SmokeUi, template: TemplateCommand, rowsBefore: number): Promise<void> {
    await ui.click(popupCommand(template.command), template.command);
    await ui.waitForCount(ENTITY_ROWS, rowsBefore + 1, "hierarchy entity rows");
    await ui.waitFor(`the new ${template.name} to be selected in the hierarchy`, async () => (await ui.texts(SELECTED_ENTITY_ROWS)).includes(template.name));
}

export async function undoCreation(ui: SmokeUi, rowsBefore: number): Promise<void> {
    await ui.press(UNDO_CHORD);
    await ui.waitForCount(ENTITY_ROWS, rowsBefore, "hierarchy entity rows after undo");
}

export async function setPlaying(ui: SmokeUi, playing: boolean): Promise<void> {
    const play = toolbarCommand(COMMANDS.play);
    const wanted = playing ? TRUE_TEXT : FALSE_TEXT;
    if (await ui.attribute(play, ARIA_PRESSED) === wanted) return;
    await ui.click(play, playing ? "the Play button" : "the Stop button");
    await ui.waitForAttribute(play, ARIA_PRESSED, wanted, "the Play button");
}

export function inputValuesScript(selector: string): string {
    return `[...document.querySelectorAll(${JSON.stringify(selector)})].map(input => input.value)`;
}

export function sameTexts(a: readonly string[], b: readonly string[]): boolean {
    return a.length === b.length && a.every((text, index) => text === b[index]);
}

export function chooseOptionScript(selector: string, value: string): string {
    return `(() => {
        const select = document.querySelector(${JSON.stringify(selector)});
        if (select === null || ![...select.options].some(option => option.value === ${JSON.stringify(value)})) return false;
        select.value = ${JSON.stringify(value)};
        select.dispatchEvent(new Event("change", {bubbles: true}));
        return true;
    })()`;
}
