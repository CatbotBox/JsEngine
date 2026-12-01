import type {EditorEntitySystem, EntitySystemsResult} from "../editorProtocol";
import {createElement} from "./dom";
import {INSPECTOR_SYSTEM_HOOK, INSPECTOR_SYSTEMS_TOGGLE_HOOK} from "../project/editorUiHooks";

const TITLE_TEXT = "Systems";
const LOADING_TEXT = "Loading…";
const NO_SYSTEMS_TEXT = "No system queries match this entity.";
const ACCESS_NOT_RECORDED_TEXT = "read/write known once it runs";
const COLLAPSED_CLASS = "collapsed";
const GROUP_SEPARATOR = " › ";

export type EntitySystemState = "running" | "idle" | "disabled" | "paused while editing";

export function entitySystemState(system: EditorEntitySystem): EntitySystemState {
    if (!system.enabled) return "disabled";
    if (system.suspendedWhileEditing) return "paused while editing";
    return system.running ? "running" : "idle";
}

export function entitySystemsTitle(result: EntitySystemsResult | undefined): string {
    return result === undefined ? TITLE_TEXT : `${TITLE_TEXT} (${result.systems.length})`;
}

export function groupPathText(system: EditorEntitySystem): string {
    return system.groupPath.join(GROUP_SEPARATOR);
}

export class EntitySystemsView {
    public readonly element: HTMLElement;
    private readonly title: HTMLElement;
    private readonly body: HTMLElement;
    private shownText: string | undefined;

    public constructor(private readonly document: Document, expanded: boolean, onToggle: (expanded: boolean) => void) {
        this.element = createElement(document, "section", "component entity-systems");
        const header = createElement(document, "header", "component-header");
        const toggle = createElement(document, "button", "component-toggle");
        toggle.type = "button";
        toggle.setAttribute(INSPECTOR_SYSTEMS_TOGGLE_HOOK, "");
        toggle.title = "Show or hide the systems whose queries match this entity";
        this.title = createElement(document, "span", "component-name", TITLE_TEXT);
        toggle.append(createElement(document, "span", "component-arrow"), this.title);
        toggle.addEventListener("click", () => {
            const nowExpanded = this.element.classList.contains(COLLAPSED_CLASS);
            this.element.classList.toggle(COLLAPSED_CLASS, !nowExpanded);
            onToggle(nowExpanded);
        });
        header.append(toggle);
        this.body = createElement(document, "div", "component-body");
        this.element.append(header, this.body);
        this.element.classList.toggle(COLLAPSED_CLASS, !expanded);
        this.show(undefined);
    }

    public show(result: EntitySystemsResult | undefined): void {
        const text = JSON.stringify(result ?? null);
        if (text === this.shownText) return;
        this.shownText = text;
        this.title.textContent = entitySystemsTitle(result);
        if (result === undefined) {
            this.body.replaceChildren(createElement(this.document, "p", "component-empty", LOADING_TEXT));
            return;
        }
        if (result.systems.length === 0) {
            this.body.replaceChildren(createElement(this.document, "p", "component-empty", NO_SYSTEMS_TEXT));
            return;
        }
        this.body.replaceChildren(...result.systems.map(system => this.systemRow(system)));
    }

    private systemRow(system: EditorEntitySystem): HTMLElement {
        const document = this.document;
        const state = entitySystemState(system);
        const row = createElement(document, "div", `entity-system ${state === "running" ? "running" : "inactive"}`);
        row.setAttribute(INSPECTOR_SYSTEM_HOOK, system.name);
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
}
