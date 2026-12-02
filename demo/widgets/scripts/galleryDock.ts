import {NULL_ENTITY, Unchanged} from "@jsengine/engine/core";
import type {Entity, World} from "@jsengine/engine/core";
import {GallerySystem} from "./gallerySystem";
import {closePanel, dockLayoutOf, dockSplit, dockStack, EMPTY_DOCK_LAYOUT, isDockPanelOpen, openPanel, UiDock, UiDockPanels, UiText} from "@jsengine/engine/ui";
import type {DockHome, DockLayout, DockNode, DockSize, UiDockPanelSource} from "@jsengine/engine/ui";
import {GalleryDock, GalleryPanel} from "./components";

export const ROWS_PANEL = "rows";
export const CONSOLE_PANEL = "console";
export const HIERARCHY_PANEL = "hierarchy";
export const INSPECTOR_PANEL = "inspector";
export const FIELDS_PANEL = "fields";
export const GALLERY_PANELS: readonly string[] = [HIERARCHY_PANEL, ROWS_PANEL, INSPECTOR_PANEL, CONSOLE_PANEL];

const ROWS_SHARE = 0.3;
const HIERARCHY_SHARE = 0.32;
const INSPECTOR_SHARE = 0.38;
const STATUS_PREFIX = "dock: ";
const NO_DOCK = "empty";
const PANEL_SEPARATOR = ",";
const ACTIVE_MARKER = "*";
const CHILD_SEPARATOR = " ";
const INCLUDE_DISABLED = true;
const PANEL_COMPONENTS = {read: {gallery: GalleryPanel}};
const EVERY_PANEL = {includeEntity: true as const, includeDisabled: INCLUDE_DISABLED};
const DOCK_COMPONENTS = {read: {gallery: GalleryDock}, write: {dock: UiDock}};
const NO_HOMES: readonly DockHome[] = [];

const PANEL_HOMES: ReadonlyMap<string, readonly DockHome[]> = new Map<string, readonly DockHome[]>([
    [ROWS_PANEL, [{withPanel: CONSOLE_PANEL}, {rootEdge: "left"}]],
    [CONSOLE_PANEL, [{withPanel: ROWS_PANEL}, {nextTo: HIERARCHY_PANEL, edge: "bottom"}, {rootEdge: "bottom"}]],
    [HIERARCHY_PANEL, [{nextTo: INSPECTOR_PANEL, edge: "left"}, {rootEdge: "left"}]],
    [INSPECTOR_PANEL, [{rootEdge: "right", share: INSPECTOR_SHARE}]],
    [FIELDS_PANEL, [{withPanel: INSPECTOR_PANEL}, {rootEdge: "right", share: INSPECTOR_SHARE}]],
]);

interface GalleryPanelLook {
    readonly title: string;
    readonly minimum: DockSize;
}

export function galleryDockLayout(): DockLayout {
    return dockLayoutOf(dockSplit("split-1", "row", [
        dockStack("stack-2", [ROWS_PANEL, CONSOLE_PANEL]),
        dockStack("stack-3", [HIERARCHY_PANEL]),
        dockStack("stack-4", [INSPECTOR_PANEL]),
    ], [ROWS_SHARE, HIERARCHY_SHARE, INSPECTOR_SHARE]));
}

export function toggledGalleryPanel(layout: DockLayout, panel: string): DockLayout {
    return isDockPanelOpen(layout, panel) ? closePanel(layout, panel) : openPanel(layout, panel, PANEL_HOMES.get(panel) ?? NO_HOMES);
}

export function galleryDockShape(node: DockNode | undefined): string {
    if (node === undefined) return NO_DOCK;
    if (node.kind === "stack") return `[${node.panels.map(panel => panel === node.active ? ACTIVE_MARKER + panel : panel).join(PANEL_SEPARATOR)}]`;
    return `${node.axis}(${node.children.map(galleryDockShape).join(CHILD_SEPARATOR)})`;
}

export function galleryDockStatus(layout: DockLayout): string {
    return STATUS_PREFIX + galleryDockShape(layout.root);
}

class GalleryDockPanels implements UiDockPanelSource {
    public readonly contents = new Map<string, Entity>();
    public readonly looks = new Map<string, GalleryPanelLook>();

    public constructor(private readonly _world: World) {
    }

    public panelsDockOf(dock: Entity): boolean {
        const entityManager = this._world.entityManager;
        return entityManager.exists(dock) && entityManager.hasComponent(dock, GalleryDock);
    }

    public contentOf(_dock: Entity, panel: string): Entity {
        return this.contents.get(panel) ?? NULL_ENTITY;
    }

    public titleOf(_dock: Entity, panel: string): string {
        return this.looks.get(panel)?.title ?? panel;
    }

    public minimumOf(_dock: Entity, panel: string): DockSize | undefined {
        return this.looks.get(panel)?.minimum;
    }
}

export class GalleryDockSystem extends GallerySystem {
    private readonly _panels = this.createEntityQuery([GalleryPanel]);
    private readonly _docks = this.createEntityQuery([GalleryDock, UiDock]);
    private readonly _everyDock = {includeEntity: true as const};
    private _source!: GalleryDockPanels;
    private _reported: DockLayout | undefined;

    protected onCreate(): void {
        this.requireAnyForUpdate(this._docks);
        this._source = new GalleryDockPanels(this.world);
        this.world.resources.getOrCreate(UiDockPanels).add(this._source);
    }

    protected override onDestroy(): void {
        this.world.resources.tryGet(UiDockPanels)?.remove(this._source);
    }

    onUpdate(): void {
        const source = this._source;
        source.contents.clear();
        source.looks.clear();
        this._panels.stream(PANEL_COMPONENTS, EVERY_PANEL).consume(({entity, gallery}) => {
            source.contents.set(gallery.panel, entity);
            source.looks.set(gallery.panel, {title: gallery.title, minimum: {width: gallery.minimumWidth, height: gallery.minimumHeight}});
        });
        this._docks.stream(DOCK_COMPONENTS, this._everyDock).consume(({gallery, dock}) => {
            const initial = dock.layout === EMPTY_DOCK_LAYOUT;
            if (initial) dock.layout = galleryDockLayout();
            this.report(gallery.status, dock.layout);
            return initial ? undefined : Unchanged;
        });
    }

    private report(status: Entity, layout: DockLayout): void {
        if (layout === this._reported) return;
        const text = this.entityManager.getComponent<UiText>(status, UiText);
        if (text === undefined) return;
        this._reported = layout;
        text.text = galleryDockStatus(layout);
    }
}
