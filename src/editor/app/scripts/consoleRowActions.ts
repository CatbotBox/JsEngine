import type {Entity, EntityManager} from "@jsengine/engine/core";
import {PointerButton} from "@jsengine/engine/input";
import {Parent} from "@jsengine/engine/translation";
import {NO_ROW_INDEX, UiList, UiListRow} from "@jsengine/engine/ui";
import type {UiEvents} from "@jsengine/engine/ui";
import type {EditorBlueprintSource} from "../../editorProtocol";
import {EditorAppConsole, EditorAppConsoleRowPart} from "./components";
import type {EditorAppConsolePanel} from "./consolePanelState";
import type {ConsoleRowPart} from "./consoleRowLook";

export type ConsoleSourceOpener = (source: EditorBlueprintSource) => void;

const MARKER_PART: ConsoleRowPart = "marker";

function isConsoleList(entityManager: EntityManager, entity: Entity): boolean {
    return entityManager.exists(entity) && entityManager.hasComponent(entity, EditorAppConsole) && entityManager.hasComponent(entity, UiList);
}

function markerRowIndex(entityManager: EntityManager, list: Entity, origin: Entity): number {
    if (!entityManager.exists(origin) || entityManager.getComponent<EditorAppConsoleRowPart>(origin, EditorAppConsoleRowPart)?.part !== MARKER_PART) return NO_ROW_INDEX;
    const rowEntity = entityManager.getComponent<Parent>(origin, Parent)?.entity;
    const row = rowEntity === undefined ? undefined : entityManager.getComponent<UiListRow>(rowEntity, UiListRow);
    return row === undefined || row.list !== list ? NO_ROW_INDEX : row.index;
}

function toggleStackOf(panel: EditorAppConsolePanel, index: number): void {
    const line = index === NO_ROW_INDEX ? undefined : panel.lines[index];
    if (line?.row.stack !== undefined) panel.view.toggleExpanded(line.row.key);
}

function activateRowOf(panel: EditorAppConsolePanel, index: number, open: ConsoleSourceOpener): void {
    const blueprint = index === NO_ROW_INDEX ? undefined : panel.lines[index]?.row.blueprint;
    if (blueprint === undefined) toggleStackOf(panel, index);
    else open(blueprint);
}

export function actOnConsoleRows(entityManager: EntityManager, events: UiEvents, panel: EditorAppConsolePanel, open: ConsoleSourceOpener): void {
    for (const activation of events.of("activate")) {
        const onMarker = markerRowIndex(entityManager, activation.target, activation.origin) !== NO_ROW_INDEX;
        if (!onMarker && isConsoleList(entityManager, activation.target)) activateRowOf(panel, activation.index, open);
    }
    for (const click of events.of("click")) {
        if (click.button === PointerButton.Left && isConsoleList(entityManager, click.target)) toggleStackOf(panel, markerRowIndex(entityManager, click.target, click.origin));
    }
}
