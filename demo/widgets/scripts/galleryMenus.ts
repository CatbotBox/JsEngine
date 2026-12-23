import {Unchanged} from "@jsengine/engine/core";
import type {System, SystemCtor} from "@jsengine/engine/core";
import {GallerySystem} from "./gallerySystem";
import {isDockPanelOpen, UiDock, UiEvents, UiMenuBar, UiText} from "@jsengine/engine/ui";
import type {DockLayout} from "@jsengine/engine/ui";
import {GalleryDock, GalleryMenus} from "./components";
import {galleryDockLayout, toggledGalleryPanel} from "./galleryDockLayout";
import {GalleryInspectorSystem} from "./galleryInspector";
import {showGalleryToast} from "./galleryToasts";
import {galleryMenuBarMenus, GalleryMenuToggles, LINE_NUMBERS_ID, PANEL_ITEM_PREFIX, PANEL_ITEMS, REDO_ID, RESET_LAYOUT_ID, UNDO_ID, WORD_WRAP_ID} from "./galleryMenuBar";

const NO_CHOICE = "none";
const STATUS_PREFIX = "last menu choice: ";
const MENU_COMPONENTS = {read: {gallery: GalleryMenus}, write: {bar: UiMenuBar}};
const DOCK_COMPONENTS = {read: {gallery: GalleryDock}, write: {dock: UiDock}};
const EVERY_BAR = {includeEntity: true as const};

type DockChange = (layout: DockLayout) => DockLayout;

function sameOpenPanels(a: readonly string[], b: readonly string[]): boolean {
    return a.length === b.length && a.every((panel, index) => panel === b[index]);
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

    override updateAfter(): readonly SystemCtor<System>[] {
        return [...super.updateAfter(), GalleryInspectorSystem];
    }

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
        if (showGalleryToast(this.world, id)) return;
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
