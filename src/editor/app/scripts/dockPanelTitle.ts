import type {EntityQuery, World} from "@jsengine/engine/core";
import type {DockPanelKind} from "../../project/dockPanelIds";
import {EditorAppPanel} from "./components";
import {widgetOf} from "./inspectorDrawer";
import {entitiesIncludingDisabled} from "./shownEntities";

export function showDockPanelTitle(world: World, panels: EntityQuery<(typeof EditorAppPanel)[]>, kind: DockPanelKind, title: string): void {
    for (const entity of entitiesIncludingDisabled(panels)) {
        const shown = widgetOf(world, entity, EditorAppPanel);
        if (shown !== undefined && shown.panel === kind && shown.title !== title) shown.title = title;
    }
}
