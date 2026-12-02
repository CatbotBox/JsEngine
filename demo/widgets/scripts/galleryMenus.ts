import {Unchanged} from "@jsengine/engine/core";
import {GallerySystem} from "./gallerySystem";
import {checkboxMenuItem, isDockPanelOpen, menuItem, submenuItem, UI_MENU_SEPARATOR, UiDock, UiEvents, UiMenuBar, UiText} from "@jsengine/engine/ui";
import type {DockLayout, UiMenuBarMenu} from "@jsengine/engine/ui";
import {GalleryDock, GalleryMenus} from "./components";
import {CONSOLE_PANEL, galleryDockLayout, HIERARCHY_PANEL, INSPECTOR_PANEL, ROWS_PANEL, toggledGalleryPanel} from "./galleryDock";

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

const PANEL_ITEMS: readonly PanelItem[] = [
    {panel: HIERARCHY_PANEL, title: "Hierarchy"},
    {panel: ROWS_PANEL, title: "Rows"},
    {panel: INSPECTOR_PANEL, title: "Inspector"},
    {panel: CONSOLE_PANEL, title: "Console"},
];
const NO_CHOICE = "none";
const STATUS_PREFIX = "last menu choice: ";
const NO_OPEN_PANELS: readonly string[] = [];
const MENU_COMPONENTS = {read: {gallery: GalleryMenus}, write: {bar: UiMenuBar}};
const DOCK_COMPONENTS = {read: {gallery: GalleryDock}, write: {dock: UiDock}};
const EVERY_BAR = {includeEntity: true as const};

type DockChange = (layout: DockLayout) => DockLayout;

export class GalleryMenuToggles {
    public wordWrap = true;
    public lineNumbers = false;
    public canRedo = false;
    public openPanels: readonly string[] = NO_OPEN_PANELS;
}

function sameOpenPanels(a: readonly string[], b: readonly string[]): boolean {
    return a.length === b.length && a.every((panel, index) => panel === b[index]);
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
    ];
}

export function galleryMenuDockChange(id: string): DockChange | undefined {
    if (id === RESET_LAYOUT_ID) return () => galleryDockLayout();
    if (!id.startsWith(PANEL_ITEM_PREFIX)) return undefined;
    const panel = id.slice(PANEL_ITEM_PREFIX.length);
    return layout => toggledGalleryPanel(layout, panel);
}

export class GalleryMenuSystem extends GallerySystem {
    private readonly _bars = this.createEntityQuery([GalleryMenus, UiMenuBar]);
    private readonly _docks = this.createEntityQuery([GalleryDock, UiDock]);
    private readonly _toggles = new GalleryMenuToggles();
    private readonly _dockChanges: DockChange[] = [];
    private _lastChoice = NO_CHOICE;
    private _menusStale = true;
    private _followedLayout: DockLayout | undefined;

    protected onCreate(): void {
        this.requireAnyForUpdate(this._bars);
    }

    onUpdate(): void {
        const chosen = this.world.resources.getOrCreate(UiEvents).of("choose");
        for (let i = 0; i < chosen.length; i++) this.apply(chosen[i].id);
        this.followDock();
        const stale = this._menusStale;
        this._menusStale = false;
        const status = STATUS_PREFIX + this._lastChoice;
        this._bars.stream(MENU_COMPONENTS, EVERY_BAR).consume(({gallery, bar}) => {
            const text = this.entityManager.getComponent<UiText>(gallery.status, UiText);
            if (text !== undefined && text.text !== status) text.text = status;
            if (!stale && bar.menus.length > 0) return Unchanged;
            bar.menus = galleryMenuBarMenus(this._toggles);
            return undefined;
        });
    }

    private apply(id: string): void {
        this._lastChoice = id;
        const toggles = this._toggles;
        const dockChange = galleryMenuDockChange(id);
        if (dockChange !== undefined) this._dockChanges.push(dockChange);
        else if (id === WORD_WRAP_ID) toggles.wordWrap = !toggles.wordWrap;
        else if (id === LINE_NUMBERS_ID) toggles.lineNumbers = !toggles.lineNumbers;
        else if (id === UNDO_ID || id === REDO_ID) toggles.canRedo = id === UNDO_ID;
        else return;
        this._menusStale = true;
    }

    private followDock(): void {
        const changes = this._dockChanges;
        let openPanels = this._toggles.openPanels;
        this._docks.stream(DOCK_COMPONENTS).consume(({dock}) => {
            for (const change of changes) dock.layout = change(dock.layout);
            if (dock.layout === this._followedLayout) return Unchanged;
            this._followedLayout = dock.layout;
            openPanels = PANEL_ITEMS.filter(({panel}) => isDockPanelOpen(dock.layout, panel)).map(({panel}) => panel);
            return changes.length > 0 ? undefined : Unchanged;
        });
        changes.length = 0;
        if (sameOpenPanels(openPanels, this._toggles.openPanels)) return;
        this._toggles.openPanels = openPanels;
        this._menusStale = true;
    }
}
