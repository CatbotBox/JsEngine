import {NULL_ENTITY, System} from "@jsengine/engine/core";
import type {Entity, SystemCtor, World} from "@jsengine/engine/core";
import {RenderingSystemGroup} from "@jsengine/engine/rendering";
import {TranslationSystemGroup} from "@jsengine/engine/translation";
import {findDockStack, isFloatingPanel, openUiContextMenu, UI_DOCK_PART_ROLES, UI_TABS_PART_ROLES, UiDock, UiDockPart, UiEvents, UiTabsPart} from "@jsengine/engine/ui";
import type {DockLayout, UiContextMenuEvent} from "@jsengine/engine/ui";
import {addableDockPanels} from "../../model/editorDockLayout";
import {dockTabMenu} from "../../model/editorMenus";
import type {MenuEntry} from "../../model/commandMenuEntries";
import {GAME_VIEW_ID} from "../../project/dockPanelIds";
import type {DockPanelId} from "../../project/dockPanelIds";
import {CommandUiMenu} from "./commandMenuItems";
import {EditorAppDock} from "./components";
import type {EditorAppCommands} from "./editorAppCommands";
import {EditorAppProject} from "./editorAppProject";
import {floatingTitleTargetOf} from "./floatingPanels";
import {widgetOf} from "./inspectorDrawer";

const NO_LEADING_ENTRIES: readonly MenuEntry[] = [];
const NO_ADDABLE_PANELS: readonly DockPanelId[] = [];

export interface DockTabTarget {
    readonly tabs: Entity;
    readonly panel: DockPanelId;
    readonly layout: DockLayout<DockPanelId>;
}

export function dockTabTargetOf(world: World, clicked: Entity): DockTabTarget | undefined {
    const part = widgetOf(world, clicked, UiTabsPart);
    if (part === undefined || part.role !== UI_TABS_PART_ROLES.title) return undefined;
    const stack = widgetOf(world, part.tabs, UiDockPart);
    if (stack === undefined || stack.role !== UI_DOCK_PART_ROLES.stack || !world.entityManager.exists(stack.dock) || !world.entityManager.hasComponent(stack.dock, EditorAppDock)) return undefined;
    const dock = widgetOf(world, stack.dock, UiDock);
    if (dock === undefined) return undefined;
    const layout = dock.layout as DockLayout<DockPanelId>;
    const panel = findDockStack(layout, stack.id)?.panels[part.index];
    return panel === undefined ? undefined : {tabs: part.tabs, panel, layout};
}

export class EditorAppDockTabMenuSystem extends System {
    private readonly _docks = this.createEntityQuery([EditorAppDock, UiDock]);
    private _menu: CommandUiMenu | undefined = undefined;
    private _menuTabs: Entity = NULL_ENTITY;

    override updateAfter(): readonly SystemCtor<System>[] {
        return [TranslationSystemGroup];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [RenderingSystemGroup];
    }

    protected onCreate(): void {
        this.requireAnyForUpdate(this._docks);
    }

    onUpdate(): void {
        const events = this.world.resources.tryGet(UiEvents);
        if (events === undefined) return;
        const commands = this.world.resources.getOrCreate(EditorAppProject).commands;
        for (const choice of events.of("choose")) {
            if (choice.target === this._menuTabs) this._menu?.run(choice.id);
        }
        for (const request of events.of("contextMenu")) this.open(request, commands);
    }

    private open(request: UiContextMenuEvent, commands: EditorAppCommands): void {
        const target = dockTabTargetOf(this.world, request.target) ?? floatingTitleTargetOf(this.world, request.target);
        if (target === undefined) return;
        const leading = target.panel === GAME_VIEW_ID ? commands.gameTarget.menuEntries : NO_LEADING_ENTRIES;
        const addable = isFloatingPanel(target.layout, target.panel) ? NO_ADDABLE_PANELS : addableDockPanels(target.layout);
        const menu = this._menu = new CommandUiMenu(dockTabMenu(commands, target.panel, addable, leading));
        this._menuTabs = target.tabs;
        openUiContextMenu(this.world, target.tabs, menu.items, request.x, request.y);
    }
}
