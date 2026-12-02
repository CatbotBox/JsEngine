import {System} from "@jsengine/engine/core";
import type {Entity, SystemCtor} from "@jsengine/engine/core";
import {RenderingSystemGroup} from "@jsengine/engine/rendering";
import {TranslationSystemGroup} from "@jsengine/engine/translation";
import {openUiContextMenu, UiEvents, UiRect} from "@jsengine/engine/ui";
import {componentTargetOf} from "../../model/componentCommands";
import {componentMenu} from "../../model/componentMenus";
import {EMPTY_SELECTION_DETAILS} from "../../model/editorRefresh";
import type {EditorWorkspace} from "../../model/editorWorkspace";
import {sharedComponents} from "../../model/multiSelection";
import {prefabMenuEntries} from "../../model/prefabCommands";
import {prefabInstanceTargetOf} from "../../model/prefabOverrideMarks";
import {CommandUiMenu} from "./commandMenuItems";
import type {EditorAppCommands} from "./editorAppCommands";
import {EditorAppProject} from "./editorAppProject";
import {EditorAppInspector} from "./inspectorComponents";
import {widgetOf} from "./inspectorDrawer";
import {EditorAppInspectorEditSystem} from "./inspectorEdits";
import {EditorAppInspectorPanel} from "./inspectorPanelState";

const MENU_ROWS_BELOW = 1;

export class EditorAppInspectorMenuSystem extends System {
    private readonly _lists = this.createEntityQuery([EditorAppInspector]);

    override updateAfter(): readonly SystemCtor<System>[] {
        return [TranslationSystemGroup, EditorAppInspectorEditSystem];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [RenderingSystemGroup];
    }

    protected onCreate(): void {
        this.requireAnyForUpdate(this._lists);
    }

    onUpdate(): void {
        const resources = this.world.resources;
        const events = resources.tryGet(UiEvents);
        const project = resources.getOrCreate(EditorAppProject);
        const workspace = project.workspace;
        if (events === undefined || workspace === undefined) return;
        const panel = resources.getOrCreate(EditorAppInspectorPanel);
        for (const choice of events.of("choose")) {
            if (panel.menuButtons.has(choice.target)) panel.menu?.run(choice.id);
        }
        for (const click of events.of("click")) {
            const typeName = panel.menuButtons.get(click.target);
            if (typeName !== undefined) this.open(click.target, typeName, project.commands, workspace, panel);
        }
    }

    private open(button: Entity, typeName: string, commands: EditorAppCommands, workspace: EditorWorkspace, panel: EditorAppInspectorPanel): void {
        const rect = widgetOf(this.world, button, UiRect);
        if (rect === undefined) return;
        const shown = sharedComponents(panel.shownDetails?.details ?? []).find(component => component.typeName === typeName);
        const target = componentTargetOf(panel.entities, typeName, workspace.schemas.get(typeName), shown?.perEntity[0]);
        const prefab = prefabInstanceTargetOf(panel.shownDetails ?? EMPTY_SELECTION_DETAILS);
        const menu = panel.menu = new CommandUiMenu([...componentMenu(commands.component, target), ...prefabMenuEntries(commands.prefab, prefab)]);
        openUiContextMenu(this.world, button, menu.items, rect.x, rect.y + MENU_ROWS_BELOW);
    }
}
