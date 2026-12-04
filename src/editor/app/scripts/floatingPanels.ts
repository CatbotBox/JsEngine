import {System} from "@jsengine/engine/core";
import type {Entity, SystemCtor, World} from "@jsengine/engine/core";
import {RenderingSystemGroup} from "@jsengine/engine/rendering";
import {TranslationSystemGroup} from "@jsengine/engine/translation";
import {EMPTY_DOCK_LAYOUT, isFloatingPanel, UiDock, UiEvents} from "@jsengine/engine/ui";
import type {DockLayout} from "@jsengine/engine/ui";
import type {DockPanelId} from "../../project/dockPanelIds";
import {EditorAppDockSystem} from "./appDock";
import {editorAppDockLayout} from "./appDockLayout";
import {EditorAppDock, EditorAppPanel} from "./components";
import type {DockTabTarget} from "./dockTabMenu";
import {EditorAppProject} from "./editorAppProject";
import {editorAppStorageOf} from "./editorAppStorage";
import {EditorAppFloatingPanelPart, FLOATING_PANEL_PARTS} from "./floatingPanelComponents";
import {FloatingPanelGestures} from "./floatingPanelGestures";
import {FloatingPanelMemory} from "./floatingPanelMemory";
import {panelContents} from "./floatingPanelPlacement";
import {FloatingPanelRoots} from "./floatingPanelRoots";

type AppDockLayout = DockLayout<DockPanelId>;

const WITH_ENTITY = {includeEntity: true as const};
const MENU_PARTS: ReadonlySet<string> = new Set([FLOATING_PANEL_PARTS.title, FLOATING_PANEL_PARTS.close]);

export function floatingTitleTargetOf(world: World, clicked: Entity): DockTabTarget | undefined {
    const part = world.entityManager.exists(clicked) ? world.entityManager.getComponent<EditorAppFloatingPanelPart>(clicked, EditorAppFloatingPanelPart) : undefined;
    const layout = world.resources.tryGet(EditorAppProject)?.ui.dock()?.layout as AppDockLayout | undefined;
    if (part === undefined || !MENU_PARTS.has(part.part) || layout === undefined || !isFloatingPanel(layout, part.panel as DockPanelId)) return undefined;
    return {tabs: clicked, panel: part.panel as DockPanelId, layout};
}

export class EditorAppFloatingPanelsSystem extends System {
    private readonly _docks = this.createEntityQuery([EditorAppDock, UiDock]);
    private readonly _panels = this.createEntityQuery([EditorAppPanel]);
    private readonly _gestures = new FloatingPanelGestures();
    private _roots!: FloatingPanelRoots;
    private _memory!: FloatingPanelMemory;

    override updateAfter(): readonly SystemCtor<System>[] {
        return [TranslationSystemGroup];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [EditorAppDockSystem, RenderingSystemGroup];
    }

    protected onCreate(): void {
        this.requireAnyForUpdate(this._docks);
        this._roots = new FloatingPanelRoots(this.world);
        this._memory = new FloatingPanelMemory(editorAppStorageOf(this.world));
        this.world.resources.getOrCreate(EditorAppProject).ui.bind(this.world);
    }

    onUpdate(): void {
        const row = this._docks.tryGetSingleton({dock: UiDock}, WITH_ENTITY);
        if (row === undefined) return;
        const floating = this.world.resources.getOrCreate(EditorAppProject).ui.floating;
        if (row.dock.layout === EMPTY_DOCK_LAYOUT) row.dock.layout = this._memory.restored(editorAppDockLayout(), floating.slots);
        const events = this.world.resources.tryGet(UiEvents);
        if (events !== undefined) this._gestures.apply(this.world, events, this._roots.shown, floating);
        const layout = row.dock.layout as AppDockLayout;
        this._roots.sync(row.entity, layout, panelContents(this._panels));
        if (!this._gestures.active) this._memory.remember(layout, floating.slots);
    }
}
