import {System} from "@jsengine/engine/core";
import type {Entity, SystemCtor} from "@jsengine/engine/core";
import {RenderingSystemGroup} from "@jsengine/engine/rendering";
import {TranslationSystemGroup} from "@jsengine/engine/translation";
import {openUiContextMenu, UI_TABS_PART_ROLES, UiEvents, UiTabs, UiTabsPart} from "@jsengine/engine/ui";
import type {UiContextMenuEvent} from "@jsengine/engine/ui";
import {sceneTabMenu} from "../../model/editorMenus";
import type {EditorWorkspace} from "../../model/editorWorkspace";
import {sceneTabStripOf} from "../../model/sceneTabStrip";
import type {SceneTabStripItem} from "../../model/sceneTabStrip";
import {CommandUiMenu} from "./commandMenuItems";
import type {EditorAppCommands} from "./editorAppCommands";
import {EditorAppProject} from "./editorAppProject";
import {widgetOf} from "./inspectorDrawer";
import {EditorAppSceneTabs} from "./sceneTabsComponents";

const NO_ITEMS: readonly SceneTabStripItem[] = [];
const NOTHING_SHOWN = "";
const NOT_CLOSABLE = false;
const STRIP_COMPONENTS = {write: {tabs: UiTabs}};

export class EditorAppSceneTabsSystem extends System {
    private readonly _strips = this.createEntityQuery([EditorAppSceneTabs, UiTabs]);
    private _items: readonly SceneTabStripItem[] = NO_ITEMS;
    private _shownKey: string | undefined;
    private _menu: CommandUiMenu | undefined;

    public get menu(): CommandUiMenu | undefined {
        return this._menu;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [TranslationSystemGroup];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [RenderingSystemGroup];
    }

    protected onCreate(): void {
        this.requireAnyForUpdate(this._strips);
    }

    onUpdate(): void {
        const resources = this.world.resources;
        const project = resources.getOrCreate(EditorAppProject);
        const workspace = project.workspace;
        const events = resources.tryGet(UiEvents);
        if (events !== undefined && workspace !== undefined) this.handle(events, project.commands, workspace);
        const strip = workspace === undefined ? undefined : sceneTabStripOf(workspace);
        const key = strip?.key ?? NOTHING_SHOWN;
        if (key === this._shownKey) return;
        this._shownKey = key;
        const items = this._items = strip?.items ?? NO_ITEMS;
        const active = items.findIndex(item => item.active);
        this._strips.stream(STRIP_COMPONENTS).consume(({tabs}) => {
            tabs.titles = items.map(item => item.label);
            tabs.active = active;
            tabs.closable = strip?.closable ?? NOT_CLOSABLE;
        });
    }

    private isStrip(entity: Entity): boolean {
        const entityManager = this.entityManager;
        return entityManager.exists(entity) && entityManager.hasComponent(entity, EditorAppSceneTabs);
    }

    private handle(events: UiEvents, commands: EditorAppCommands, workspace: EditorWorkspace): void {
        const resync = (): void => {
            this._shownKey = undefined;
        };
        for (const change of events.of("change")) {
            const index = this.isStrip(change.target) ? widgetOf(this.world, change.target, UiTabs)?.active : undefined;
            const chosen = index === undefined ? undefined : this._items[index];
            if (chosen !== undefined && !chosen.active) workspace.scenes.activate(chosen.tab).then(resync, resync);
        }
        for (const close of events.of("close")) {
            const closed = this.isStrip(close.target) ? this._items[close.index] : undefined;
            if (closed !== undefined) commands.scene.closeTab.runWith(closed.tab);
        }
        for (const request of events.of("contextMenu")) this.openMenu(request, commands);
        for (const choice of events.of("choose")) {
            if (this.isStrip(choice.target)) this._menu?.run(choice.id);
        }
    }

    private openMenu(request: UiContextMenuEvent, commands: EditorAppCommands): void {
        const part = widgetOf(this.world, request.target, UiTabsPart);
        const item = part === undefined || part.role !== UI_TABS_PART_ROLES.title || !this.isStrip(part.tabs) ? undefined : this._items[part.index];
        if (part === undefined || item === undefined) return;
        const menu = this._menu = new CommandUiMenu(sceneTabMenu(commands, item.tab, item.active));
        openUiContextMenu(this.world, part.tabs, menu.items, request.x, request.y);
    }
}
