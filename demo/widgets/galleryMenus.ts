import {System, Unchanged} from "@jsengine/engine/core";
import {checkboxMenuItem, menuItem, submenuItem, UI_MENU_SEPARATOR, UiEvents, UiMenuBar, UiText} from "@jsengine/engine/ui";
import type {UiMenuBarMenu} from "@jsengine/engine/ui";
import {GalleryMenus} from "./components";

export const WORD_WRAP_ID = "view.wordWrap";
export const LINE_NUMBERS_ID = "view.lineNumbers";
export const UNDO_ID = "edit.undo";
export const REDO_ID = "edit.redo";

const NO_CHOICE = "none";
const STATUS_PREFIX = "last menu choice: ";
const MENU_COMPONENTS = {read: {gallery: GalleryMenus}, write: {bar: UiMenuBar}};
const EVERY_BAR = {includeEntity: true as const};

export class GalleryMenuToggles {
    public wordWrap = true;
    public lineNumbers = false;
    public canRedo = false;
}

export function galleryMenuBarMenus({wordWrap, lineNumbers, canRedo}: Readonly<GalleryMenuToggles>): UiMenuBarMenu[] {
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
            ],
        },
    ];
}

export class GalleryMenuSystem extends System {
    private readonly _bars = this.createEntityQuery([GalleryMenus, UiMenuBar]);
    private readonly _toggles = new GalleryMenuToggles();
    private _lastChoice = NO_CHOICE;
    private _menusStale = true;

    protected onCreate(): void {
        this.requireAnyForUpdate(this._bars);
    }

    onUpdate(): void {
        const chosen = this.world.resources.getOrCreate(UiEvents).of("choose");
        for (let i = 0; i < chosen.length; i++) this.apply(chosen[i].id);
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
        if (id === WORD_WRAP_ID) toggles.wordWrap = !toggles.wordWrap;
        else if (id === LINE_NUMBERS_ID) toggles.lineNumbers = !toggles.lineNumbers;
        else if (id === UNDO_ID || id === REDO_ID) toggles.canRedo = id === UNDO_ID;
        else return;
        this._menusStale = true;
    }
}
