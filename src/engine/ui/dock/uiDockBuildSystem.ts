import {NULL_ENTITY, System} from "../../core";
import type {Entity} from "../../core";
import {RenderingSystemGroup} from "../../rendering/renderingSystemGroup";
import {HierarchySyncSystem} from "../../translation/hierarchySyncSystem";
import {UiBox} from "../node/uiBox";
import {UiContentBox} from "../node/uiContentBox";
import {maximizedDockStack, UI_DOCK_PANEL_DRAG_KIND, UiDock} from "./uiDock";
import {UiDockBuilder} from "./uiDockBuilder";
import type {DockBuildContext} from "./uiDockBuilder";
import {dockContentRect} from "./uiDockDrop";
import {UiDockPanels} from "./uiDockPanels";
import {UI_DOCK_PART_ROLES, UiDockPart} from "./uiDockPart";
import {styleDockPreview} from "./uiDockParts";
import {endDockDrag, NO_DRAGGED_PANEL, NO_MAXIMIZED_STACK, UiDockState} from "./uiDockState";
import {dockThemeOf} from "./uiDockTheme";
import {dragSessionOf, UI_DRAG_PHASES} from "../input/uiDragDrop";
import {UiOffset} from "../node/uiOffset";
import {UiSize} from "../node/uiSize";
import {splitThemeOf} from "./uiSplitTheme";
import {UiDockOrderSystem} from "./uiDockOrderSystem";
import {UiLayoutSystem} from "../node/uiLayoutSystem";
import {UiTabsPageSystem} from "./uiTabsPageSystem";
import type {SystemCtor} from "../../core/system";

export const MAX_DOCK_BUILD_PASSES = 4;

const DOCK_COMPONENTS = {read: {dock: UiDock}};
const EVERY_DOCK = {includeEntity: true as const};
const PART_COMPONENTS = {read: {part: UiDockPart}};
const EVERY_PART = {includeEntity: true, includeDisabled: true} as const;
const ENABLED = true;
const DISABLED = false;

export class UiDockBuildSystem extends System {
    private readonly _docks = this.createEntityQuery([UiDock, UiDockState]);
    private readonly _parts = this.createEntityQuery([UiDockPart]);
    private readonly _builder = new UiDockBuilder(this);
    private readonly _content = new UiContentBox();
    private readonly _gathered: Entity[] = [];

    override systemGroup() {
        return RenderingSystemGroup;
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [UiDockOrderSystem, UiTabsPageSystem, UiLayoutSystem];
    }

    protected onCreate() {
        this.requireAnyForUpdate(this._docks);
        this.world.resources.getOrCreate(UiDockPanels);
    }

    onUpdate() {
        const docks = this.gatherDocks();
        for (let pass = 0; pass < MAX_DOCK_BUILD_PASSES; pass++) {
            for (const dock of docks) this.build(dock);
            if (!this.flush()) break;
        }
        for (const dock of docks) this.refresh(dock);
        this.flush();
    }

    private gatherDocks(): readonly Entity[] {
        const gathered = this._gathered;
        gathered.length = 0;
        this._docks.stream(DOCK_COMPONENTS, EVERY_DOCK).consume(({entity}) => {
            gathered.push(entity);
        });
        return gathered;
    }

    private flush(): boolean {
        if (!this._builder.flush()) return false;
        this.world.getOrCreateSystem(HierarchySyncSystem).update();
        return true;
    }

    private contextOf(dock: Entity): DockBuildContext {
        const entityManager = this.entityManager;
        const component = entityManager.getComponent<UiDock>(dock, UiDock)!;
        const layout = component.layout;
        if (component.maximized !== NO_MAXIMIZED_STACK && maximizedDockStack(layout, component.maximized) === undefined) component.maximized = NO_MAXIMIZED_STACK;
        return {
            dock,
            layout,
            state: entityManager.getComponent<UiDockState>(dock, UiDockState)!,
            source: this.world.resources.getOrCreate(UiDockPanels).sourceFor(dock),
            theme: dockThemeOf(this.world),
            thickness: splitThemeOf(this.world).thickness,
            dragKind: UI_DOCK_PANEL_DRAG_KIND,
            maximized: component.maximized,
        };
    }

    private build(dock: Entity): void {
        if (!this.entityManager.exists(dock)) return;
        const context = this.contextOf(dock);
        const state = context.state;
        if (state.preview === NULL_ENTITY) this.takeBackParts(dock, state);
        if (context.layout !== state.built || context.maximized !== state.builtMaximized) this._builder.build(context);
    }

    private takeBackParts(dock: Entity, state: UiDockState): void {
        this._parts.stream(PART_COMPONENTS, EVERY_PART).consume(({entity, part}) => {
            if (part.dock === dock) (part.role === UI_DOCK_PART_ROLES.page ? state.pages : state.nodes).set(part.id, entity);
        });
    }

    private refresh(dock: Entity): void {
        if (!this.entityManager.exists(dock)) return;
        const context = this.contextOf(dock);
        const state = context.state;
        if (state.built !== undefined) this._builder.refresh({...context, layout: state.built});
        if (state.dragged !== NO_DRAGGED_PANEL && dragSessionOf(this.world).phase !== UI_DRAG_PHASES.dragging) endDockDrag(state);
        this.placePreview(dock, state);
    }

    private placePreview(dock: Entity, state: Readonly<UiDockState>): void {
        const entityManager = this.entityManager;
        const preview = state.preview;
        if (preview === NULL_ENTITY || !entityManager.exists(preview)) return;
        const shown = entityManager.isEnabled(preview);
        const drop = state.drop;
        if (drop === undefined) {
            if (shown) entityManager.setEnabledState(preview, DISABLED);
            return;
        }
        const content = dockContentRect(entityManager, dock, this._content);
        const offset = entityManager.getComponent<UiOffset>(preview, UiOffset)!;
        const size = entityManager.getComponent<UiSize>(preview, UiSize)!;
        offset.x = Math.round(drop.preview.left - content.left);
        offset.y = Math.round(drop.preview.top - content.top);
        size.width = Math.round(drop.preview.width);
        size.height = Math.round(drop.preview.height);
        styleDockPreview(dockThemeOf(this.world), entityManager.getComponent<UiBox>(preview, UiBox)!);
        if (!shown) entityManager.setEnabledState(preview, ENABLED);
    }
}
