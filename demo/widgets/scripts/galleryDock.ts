import {NULL_ENTITY, Unchanged} from "@jsengine/engine/core";
import type {Entity, System, SystemCtor, World} from "@jsengine/engine/core";
import {GallerySystem} from "./gallerySystem";
import {EMPTY_DOCK_LAYOUT, UiDock, UiDockPanels, UiText} from "@jsengine/engine/ui";
import type {DockLayout, DockSize, UiDockPanelSource} from "@jsengine/engine/ui";
import {GalleryDock, GalleryPanel} from "./components";
import {GalleryBlueprintsToggleSystem} from "./galleryBlueprints";
import {galleryDockLayout, galleryDockStatus} from "./galleryDockLayout";

const INCLUDE_DISABLED = true;
const PANEL_COMPONENTS = {read: {gallery: GalleryPanel}};
const EVERY_PANEL = {includeEntity: true as const, includeDisabled: INCLUDE_DISABLED};
const DOCK_COMPONENTS = {read: {gallery: GalleryDock}, write: {dock: UiDock}};

interface GalleryPanelLook {
    readonly title: string;
    readonly minimum: DockSize;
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

    override updateAfter(): readonly SystemCtor<System>[] {
        return [...super.updateAfter(), GalleryBlueprintsToggleSystem];
    }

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
