import type {EditorEntitySystem} from "../editorProtocol";
import {ACCESS_NOT_RECORDED_TEXT, componentAccessTitle, groupPathText, selectSystemTitle} from "../model/entitySystemsPanel";
import {isRunningSystem, systemStateText} from "../model/systemTree";
import {ENTITY_SYSTEM_HOOK} from "../project/editorUiHooks";
import {createElement} from "./dom";

const SELECTED_CLASS = "selected";
const NO_GROUP_PATH = "";

export function createEntitySystemRow(document: Document, system: EditorEntitySystem): HTMLElement {
    const row = createElement(document, "div", `entity-system ${isRunningSystem(system) ? "running" : "inactive"}`);
    row.setAttribute(ENTITY_SYSTEM_HOOK, system.name);
    row.setAttribute("role", "option");
    row.title = selectSystemTitle(system.name);
    const heading = createElement(document, "div", "entity-system-heading");
    heading.append(
        createElement(document, "span", "entity-system-name", system.name),
        createElement(document, "span", "entity-system-state", systemStateText(system)),
    );
    row.append(heading);
    const path = groupPathText(system);
    if (path !== NO_GROUP_PATH) row.append(createElement(document, "div", "entity-system-group", path));
    const access = createElement(document, "div", "entity-system-access");
    for (const component of system.components) {
        const chip = createElement(document, "span", `entity-system-component ${component.access}`, component.typeName);
        chip.title = componentAccessTitle(component.typeName, component.access);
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
