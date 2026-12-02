import type {EditorEntitySystem} from "../editorProtocol";
import {systemStateText} from "../model/systemTree";
import type {SystemStateText} from "../model/systemTree";
import {ENTITY_SYSTEM_HOOK} from "../project/editorUiHooks";
import {createElement} from "./dom";

export const ACCESS_NOT_RECORDED_TEXT = "read/write known once it runs";
export const GROUP_SEPARATOR = " › ";
const SELECTED_CLASS = "selected";
const RUNNING_STATE_TEXT: SystemStateText = "running";

export function entitySystemState(system: EditorEntitySystem): SystemStateText {
    return systemStateText(system);
}

export function groupPathText(system: EditorEntitySystem): string {
    return system.groupPath.join(GROUP_SEPARATOR);
}

export function createEntitySystemRow(document: Document, system: EditorEntitySystem): HTMLElement {
    const state = entitySystemState(system);
    const row = createElement(document, "div", `entity-system ${state === RUNNING_STATE_TEXT ? "running" : "inactive"}`);
    row.setAttribute(ENTITY_SYSTEM_HOOK, system.name);
    row.setAttribute("role", "option");
    row.title = `Select ${system.name}`;
    const heading = createElement(document, "div", "entity-system-heading");
    heading.append(
        createElement(document, "span", "entity-system-name", system.name),
        createElement(document, "span", "entity-system-state", state),
    );
    row.append(heading);
    const path = groupPathText(system);
    if (path !== "") row.append(createElement(document, "div", "entity-system-group", path));
    const access = createElement(document, "div", "entity-system-access");
    for (const component of system.components) {
        const chip = createElement(document, "span", `entity-system-component ${component.access}`, component.typeName);
        chip.title = `${component.typeName}: ${component.access}`;
        access.append(chip);
    }
    if (!system.accessRecorded) access.append(createElement(document, "span", "entity-system-note", ACCESS_NOT_RECORDED_TEXT));
    row.append(access);
    return row;
}

export function showEntitySystemRowSelected(row: HTMLElement, selected: boolean): void {
    row.classList.toggle(SELECTED_CLASS, selected);
    row.setAttribute("aria-selected", String(selected));
}
