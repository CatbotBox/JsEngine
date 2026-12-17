import {System} from "@jsengine/engine/core";
import type {Entity, SystemCtor} from "@jsengine/engine/core";
import {RenderingSystemGroup} from "@jsengine/engine/rendering";
import {TranslationSystemGroup} from "@jsengine/engine/translation";
import {openUiContextMenu, UI_TABS_PART_ROLES, UiEvents, UiTabs, UiTabsPart} from "@jsengine/engine/ui";
import type {UiContextMenuEvent} from "@jsengine/engine/ui";
import {sceneTabMenu} from "../../model/editorMenus";
import type {EditorWorkspace} from "../../model/editorWorkspace";
import {sceneTabStripOf} from "../../model/sceneTabStrip";
import {blueprintPathAt, NO_SCENE_AND_BLUEPRINT_TABS, sceneAndBlueprintTabsOf} from "./blueprintTabStrip";
import type {SceneAndBlueprintTabs} from "./blueprintTabStrip";
import {CommandUiMenu} from "./commandMenuItems";
import type {EditorAppBlueprints} from "./editorAppBlueprints";
import type {EditorAppCommands} from "./editorAppCommands";
import {EditorAppProject} from "./editorAppProject";
import {widgetOf} from "./inspectorDrawer";
import {EditorAppSceneTabs} from "./sceneTabsComponents";

const STRIP_COMPONENTS = {write: {tabs: UiTabs}};

export class EditorAppSceneTabsSystem extends System {
    private readonly _strips = this.createEntityQuery([EditorAppSceneTabs, UiTabs]);
    private _shown: SceneAndBlueprintTabs = NO_SCENE_AND_BLUEPRINT_TABS;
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
        if (events !== undefined && workspace !== undefined) this.handle(events, project.commands, workspace, project.blueprints);
        const shown = sceneAndBlueprintTabsOf(workspace === undefined ? undefined : sceneTabStripOf(workspace), project.blueprints);
        if (shown.key === this._shownKey) return;
        this._shownKey = shown.key;
        this._shown = shown;
        this._strips.stream(STRIP_COMPONENTS).consume(({tabs}) => {
            tabs.titles = [...shown.titles];
            tabs.active = shown.active;
            tabs.closable = shown.closable;
        });
    }

    private isStrip(entity: Entity): boolean {
        return this.entityManager.exists(entity) && this.entityManager.hasComponent(entity, EditorAppSceneTabs);
    }

    private handle(events: UiEvents, commands: EditorAppCommands, workspace: EditorWorkspace, blueprints: EditorAppBlueprints): void {
        const resync = (): void => {
            this._shownKey = undefined;
        };
        for (const change of events.of("change")) {
            const index = this.isStrip(change.target) ? widgetOf(this.world, change.target, UiTabs)?.active : undefined;
            if (index !== undefined) this.choose(index, workspace, blueprints, resync);
        }
        for (const close of events.of("close")) {
            if (!this.isStrip(close.target)) continue;
            const closed = this._shown.scenes[close.index], blueprint = blueprintPathAt(this._shown, close.index);
            if (closed !== undefined && this._shown.scenesClosable) commands.scene.closeTab.runWith(closed.tab);
            if (blueprint !== undefined) blueprints.close(blueprint).then(resync, resync);
            resync();
        }
        for (const request of events.of("contextMenu")) this.openMenu(request, commands);
        for (const choice of events.of("choose")) {
            if (this.isStrip(choice.target)) this._menu?.run(choice.id);
        }
    }

    private choose(index: number, workspace: EditorWorkspace, blueprints: EditorAppBlueprints, resync: () => void): void {
        const chosen = this._shown.scenes[index], blueprint = blueprintPathAt(this._shown, index);
        if (blueprint !== undefined) blueprints.showBlueprint(blueprint);
        if (chosen !== undefined) blueprints.showScene();
        if (chosen !== undefined && !chosen.active) workspace.scenes.activate(chosen.tab).then(resync, resync);
        resync();
    }

    private openMenu(request: UiContextMenuEvent, commands: EditorAppCommands): void {
        const part = widgetOf(this.world, request.target, UiTabsPart);
        const item = part === undefined || part.role !== UI_TABS_PART_ROLES.title || !this.isStrip(part.tabs) ? undefined : this._shown.scenes[part.index];
        if (part === undefined || item === undefined) return;
        const menu = this._menu = new CommandUiMenu(sceneTabMenu(commands, item.tab, item.active));
        openUiContextMenu(this.world, part.tabs, menu.items, request.x, request.y);
    }
}
