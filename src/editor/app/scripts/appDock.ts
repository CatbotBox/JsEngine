import {ComponentType, NULL_ENTITY, System, Unchanged} from "@jsengine/engine/core";
import type {Entity, SystemCtor, World} from "@jsengine/engine/core";
import {untrackedComponentOf} from "@jsengine/engine/scene";
import {RenderingSystemGroup} from "@jsengine/engine/rendering";
import {TranslationSystemGroup} from "@jsengine/engine/translation";
import {EMPTY_DOCK_LAYOUT, UiDock, UiDockPanels} from "@jsengine/engine/ui";
import type {DockLayout, DockSize, UiDockPanelSource} from "@jsengine/engine/ui";
import {floatingDockPanels} from "../../model/floatingDockPanels";
import {editorAppDockLayout} from "./appDockLayout";
import {EditorAppDock, EditorAppPanel} from "./components";

const INCLUDE_DISABLED = true;
const PANEL_COMPONENTS = {read: {panel: EditorAppPanel}};
const EVERY_PANEL = {includeEntity: true as const, includeDisabled: INCLUDE_DISABLED};
const DOCK_COMPONENTS = {write: {dock: UiDock}};
const NO_PANELS: ReadonlySet<string> = new Set();

interface EditorAppPanelLook {
    readonly title: string;
    readonly minimum: DockSize;
}

class EditorAppDockPanels implements UiDockPanelSource {
    public readonly contents = new Map<string, Entity>();
    public readonly looks = new Map<string, EditorAppPanelLook>();
    private _floatingLayout: DockLayout | undefined = undefined;
    private _floating: ReadonlySet<string> = NO_PANELS;

    public constructor(private readonly _world: World) {
    }

    public panelsDockOf(dock: Entity): boolean {
        const entityManager = this._world.entityManager;
        return entityManager.exists(dock) && entityManager.hasComponent(dock, EditorAppDock);
    }

    public contentOf(dock: Entity, panel: string): Entity {
        return this.floatingIn(dock).has(panel) ? NULL_ENTITY : this.contents.get(panel) ?? NULL_ENTITY;
    }

    public titleOf(_dock: Entity, panel: string): string {
        return this.looks.get(panel)?.title ?? panel;
    }

    public minimumOf(_dock: Entity, panel: string): DockSize | undefined {
        return this.looks.get(panel)?.minimum;
    }

    private floatingIn(dock: Entity): ReadonlySet<string> {
        const layout = untrackedComponentOf<UiDock>(this._world, dock, ComponentType.of(UiDock))?.layout;
        if (layout !== this._floatingLayout) {
            this._floatingLayout = layout;
            this._floating = layout === undefined ? NO_PANELS : floatingDockPanels(layout);
        }
        return this._floating;
    }
}

export class EditorAppDockSystem extends System {
    private readonly _panels = this.createEntityQuery([EditorAppPanel]);
    private readonly _docks = this.createEntityQuery([EditorAppDock, UiDock]);
    private _source!: EditorAppDockPanels;

    override updateAfter(): readonly SystemCtor<System>[] {
        return [TranslationSystemGroup];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [RenderingSystemGroup];
    }

    protected onCreate(): void {
        this.requireAnyForUpdate(this._docks);
        this._source = new EditorAppDockPanels(this.world);
        this.world.resources.getOrCreate(UiDockPanels).add(this._source);
    }

    protected override onDestroy(): void {
        this.world.resources.tryGet(UiDockPanels)?.remove(this._source);
    }

    onUpdate(): void {
        const source = this._source;
        source.contents.clear();
        source.looks.clear();
        this._panels.stream(PANEL_COMPONENTS, EVERY_PANEL).consume(({entity, panel}) => {
            source.contents.set(panel.panel, entity);
            source.looks.set(panel.panel, {title: panel.title, minimum: {width: panel.minimumWidth, height: panel.minimumHeight}});
        });
        this._docks.stream(DOCK_COMPONENTS).consume(({dock}) => {
            if (dock.layout !== EMPTY_DOCK_LAYOUT) return Unchanged;
            dock.layout = editorAppDockLayout();
            return undefined;
        });
    }
}
