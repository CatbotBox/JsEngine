import {checkboxMenuItem, menuItem, submenuItem, UI_MENU_SEPARATOR} from "@jsengine/engine/ui";
import type {UiMenuBarMenu} from "@jsengine/engine/ui";
import {CONSOLE_PANEL, HIERARCHY_PANEL, INSPECTOR_PANEL, ROWS_PANEL} from "./galleryDockLayout";
import {galleryNotifyMenu} from "./galleryToasts";

export const WORD_WRAP_ID = "view.wordWrap";
export const LINE_NUMBERS_ID = "view.lineNumbers";
export const UNDO_ID = "edit.undo";
export const REDO_ID = "edit.redo";
export const RESET_LAYOUT_ID = "view.resetLayout";
export const PANEL_ITEM_PREFIX = "view.panel.";

interface PanelItem {
    readonly panel: string;
    readonly title: string;
}

export const PANEL_ITEMS: readonly PanelItem[] = [
    {panel: HIERARCHY_PANEL, title: "Hierarchy"},
    {panel: ROWS_PANEL, title: "Rows"},
    {panel: INSPECTOR_PANEL, title: "Inspector"},
    {panel: CONSOLE_PANEL, title: "Console"},
];
const NO_OPEN_PANELS: readonly string[] = [];

export class GalleryMenuToggles {
    public wordWrap = true;
    public lineNumbers = false;
    public canRedo = false;
    public openPanels: readonly string[] = NO_OPEN_PANELS;
}

export function galleryMenuBarMenus({wordWrap, lineNumbers, canRedo, openPanels}: Readonly<GalleryMenuToggles>): UiMenuBarMenu[] {
    return [
        {
            label: "File",
            items: [
                menuItem("file.new", "New", {shortcut: "Ctrl+N"}),
                menuItem("file.open", "Open...", {shortcut: "Ctrl+O"}),
                submenuItem("file.recent", "Open Recent", [
                    menuItem("file.recent.gallery", "gallery.scene.json"),
                    menuItem("file.recent.row", "galleryRow.prefab.json"),
                    submenuItem("file.recent.more", "More", [
                        menuItem("file.recent.more.input", "input.asset.json"),
                        menuItem("file.recent.more.project", "jsengine.project.json"),
                    ]),
                ]),
                UI_MENU_SEPARATOR,
                menuItem("file.export", "Export...", {disabled: true, disabledReason: "Nothing to export: the gallery has no document"}),
            ],
        },
        {
            label: "Edit",
            items: [
                menuItem(UNDO_ID, "Undo", {shortcut: "Ctrl+Z"}),
                menuItem(REDO_ID, "Redo", {shortcut: "Ctrl+Y", disabled: !canRedo, disabledReason: "Nothing to redo: choose Undo first"}),
                UI_MENU_SEPARATOR,
                menuItem("edit.selectAll", "Select All", {shortcut: "Ctrl+A"}),
            ],
        },
        {
            label: "View",
            items: [
                checkboxMenuItem(WORD_WRAP_ID, "Word Wrap", wordWrap),
                checkboxMenuItem(LINE_NUMBERS_ID, "Line Numbers", lineNumbers),
                UI_MENU_SEPARATOR,
                submenuItem("view.zoom", "Zoom", [
                    menuItem("view.zoom.in", "Zoom In", {shortcut: "Ctrl+="}),
                    menuItem("view.zoom.out", "Zoom Out", {shortcut: "Ctrl+-"}),
                    UI_MENU_SEPARATOR,
                    submenuItem("view.zoom.presets", "Presets", [
                        menuItem("view.zoom.presets.half", "50%"),
                        menuItem("view.zoom.presets.actual", "100%"),
                        menuItem("view.zoom.presets.double", "200%"),
                    ]),
                ]),
                UI_MENU_SEPARATOR,
                menuItem(RESET_LAYOUT_ID, "Reset Layout"),
                UI_MENU_SEPARATOR,
                ...PANEL_ITEMS.map(({panel, title}) => checkboxMenuItem(PANEL_ITEM_PREFIX + panel, title, openPanels.includes(panel))),
            ],
        },
        galleryNotifyMenu(),
    ];
}
